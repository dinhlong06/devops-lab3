# NT548 Lab 03

Ứng dụng gồm frontend, catalog và orders. Frontend gọi hai API qua Service trong namespace lab03. Catalog cung cấp JSON sản phẩm và xuất số liệu HTTP ở /metrics.

## Tạo cluster và chạy ứng dụng

Chạy Docker Desktop ở chế độ Linux containers. Cần kind, kubectl và Helm. Từ PowerShell ở thư mục repo:

```
kind create cluster --name nt548 --config kind-config.yaml
helm upgrade --install cilium oci://quay.io/cilium/charts/cilium --version 1.20.5 --kube-context kind-nt548 -n kube-system -f cilium-values.yaml
kubectl --context kind-nt548 -n kube-system rollout status ds/cilium --timeout=5m
kubectl --context kind-nt548 wait --for=condition=Ready node/nt548-control-plane --timeout=3m
docker build -t lab03-microservices:local .
kind load docker-image lab03-microservices:local --name nt548
kubectl --context kind-nt548 apply -f catalog.yaml -f orders.yaml -f frontend.yaml
kubectl --context kind-nt548 -n lab03 get deploy,pods,svc
kubectl --context kind-nt548 -n lab03 port-forward svc/frontend 18002:8000
```

Mở http://localhost:18002/ và kiểm tra dòng **Order 101: 2 × Keyboard (pending)**.

## Cài giám sát và nạp dashboard

Chart kube-prometheus-stack **96.2.1** triển khai cả Prometheus, Grafana, Alertmanager, Node Exporter và kube-state-metrics.

```
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update
helm upgrade --install monitoring prometheus-community/kube-prometheus-stack --version 96.2.1 --kube-context kind-nt548 -n monitoring --create-namespace -f values.yaml
kubectl --context kind-nt548 apply -f service-monitor.yaml -f prometheus-rules.yaml

$raw = kubectl --context kind-nt548 -n monitoring create configmap lab03-grafana-dashboards --from-file=dashboards --dry-run=client -o json
$cm = ($raw -join [Environment]::NewLine) | ConvertFrom-Json
$cm.metadata | Add-Member -NotePropertyName labels -NotePropertyValue @{ grafana_dashboard = '1' } -Force
$cm | ConvertTo-Json -Depth 20 | kubectl --context kind-nt548 apply -f -
```

Trong Prometheus, kiểm tra Catalog ở trang Targets hoặc chạy `up{namespace="lab03",service="catalog"}`. Kết quả 1 nghĩa là target UP. Tải lại frontend để sinh lưu lượng. Hai dashboard tự xây là **NT548 · Kubernetes** và **NT548 · Catalog**. Dashboard Kubernetes có dropdown namespace, mặc định lab03.

Grafana dùng tài khoản admin. Đọc mật khẩu ngay trên máy khi cần:

```
$encoded = kubectl --context kind-nt548 -n monitoring get secret monitoring-grafana -o jsonpath='{.data.admin-password}'
[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($encoded))
```

## Thử cảnh báo

Ba rule nằm trong prometheus-rules.yaml. Để thử Lab03CatalogHigh5xx, bơm lỗi 503 khoảng 75 giây:

```
@'
(async () => {
  const end = Date.now() + 75000;
  while (Date.now() < end) {
    const response = await fetch("http://catalog:8001/products?fail=1");
    if (response.status !== 503) throw new Error("Expected HTTP 503");
    await new Promise(resolve => setTimeout(resolve, 500));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
'@ | kubectl --context kind-nt548 -n lab03 exec -i deployment/frontend -- node
```

Trong lúc tạo lỗi, mở Alerts ở Prometheus và Alertmanager rồi kiểm tra Lab03CatalogHigh5xx chuyển sang Firing.

### Cấu hình Slack và Gmail bằng YAML

Sao chép hai file mẫu sang file local rồi điền thông tin. Cả hai file local đã được Git bỏ qua.

```
Copy-Item alertmanager-secret.example.yaml alertmanager-secret.local.yaml
Copy-Item alertmanager-config.example.yaml alertmanager-config.local.yaml
notepad alertmanager-secret.local.yaml
notepad alertmanager-config.local.yaml
```

Trong file Secret, điền webhook Slack và Gmail App Password ở stringData. Trong file AlertmanagerConfig, điền tên kênh và các địa chỉ gửi, nhận. Giữ nguyên tên Secret và hai key để Alertmanager tham chiếu đúng.

Nếu cluster mới chưa có Secret, chạy lệnh create dưới đây. Nếu Secret đã tồn tại, dùng lệnh replace với cùng file và tên Secret.

```
kubectl --context kind-nt548 create -f alertmanager-secret.local.yaml
# Dùng lệnh này khi Secret đã tồn tại
# kubectl --context kind-nt548 replace -f alertmanager-secret.local.yaml
kubectl --context kind-nt548 apply -f alertmanager-config.local.yaml
```

Chạy lại bài thử 503. Kiểm tra thông báo trong kênh Slack đã chọn và hộp thư nhận Gmail. Chỉ đưa hai file example lên GitHub.

## Truy cập ba giao diện qua HTTPS

```
helm upgrade --install cert-manager oci://quay.io/jetstack/charts/cert-manager --version v1.21.3 --kube-context kind-nt548 -n cert-manager --create-namespace --set crds.enabled=true
kubectl --context kind-nt548 -n cert-manager rollout status deployment/cert-manager-webhook --timeout=3m
kubectl --context kind-nt548 apply -f monitoring-ingress.yaml
kubectl --context kind-nt548 -n monitoring wait --for=condition=Ready certificate --all --timeout=3m
kubectl --context kind-nt548 -n monitoring get ingress,certificate
```

- Grafana: https://grafana.lab03.localhost:18443
- Prometheus: https://prometheus.lab03.localhost:18443
- Alertmanager: https://alertmanager.lab03.localhost:18443

Ingress dùng class cilium. Cổng 18443 của máy ánh xạ tới cổng HTTPS 8443 trên node kind. ClusterIssuer cấp chứng chỉ self-signed cho từng tên. Nếu cần chỉ định địa chỉ loopback khi kiểm tra cục bộ, dùng:

```
curl.exe --noproxy "*" --resolve "grafana.lab03.localhost:18443:127.0.0.1" -k https://grafana.lab03.localhost:18443/api/health
curl.exe --noproxy "*" --resolve "prometheus.lab03.localhost:18443:127.0.0.1" -k https://prometheus.lab03.localhost:18443/-/ready
curl.exe --noproxy "*" --resolve "alertmanager.lab03.localhost:18443:127.0.0.1" -k https://alertmanager.lab03.localhost:18443/-/ready
```
