[CmdletBinding()]
param([string] $Context = 'kind-nt548')

$ErrorActionPreference = 'Stop'
$slackChannel = Read-Host 'Slack channel (e.g. #lab-alerts)'
$smtpServer = Read-Host 'SMTP server and port (e.g. smtp.example.org:587)'
$smtpUser = Read-Host 'SMTP username'
$mailFrom = Read-Host 'Sender email address'
$mailTo = Read-Host 'Recipient email address'
$credentialName = 'lab03-alert-credentials'
if (@($slackChannel, $smtpServer, $smtpUser, $mailFrom, $mailTo) -contains '') {
    throw 'All Slack and email configuration fields are required.'
}

$route = @{
    apiVersion = 'monitoring.coreos.com/v1alpha1'
    kind = 'AlertmanagerConfig'
    metadata = @{ name = 'lab03-notifications'; namespace = 'monitoring'; labels = @{ release = 'monitoring' } }
    spec = @{
        route = @{
            receiver = 'slack-and-email'
            matchers = @(@{ name = 'alertname'; matchType = '=~'; value = 'Lab03.*' })
            groupBy = @('alertname')
            groupWait = '5s'
            groupInterval = '1m'
            repeatInterval = '1h'
        }
        receivers = @(@{
            name = 'slack-and-email'
            slackConfigs = @(@{
                channel = $slackChannel
                apiURL = @{ name = $credentialName; key = 'slack-webhook' }
                sendResolved = $true
            })
            emailConfigs = @(@{
                smarthost = $smtpServer
                authUsername = $smtpUser
                authPassword = @{ name = $credentialName; key = 'smtp-password' }
                from = $mailFrom
                to = $mailTo
                requireTLS = $true
                sendResolved = $true
            })
        })
    }
}

$secret = @{
    apiVersion = 'v1'
    kind = 'Secret'
    metadata = @{ name = $credentialName; namespace = 'monitoring' }
    type = 'Opaque'
    stringData = @{
        'slack-webhook' = [System.Net.NetworkCredential]::new('', (Read-Host 'Slack Incoming Webhook URL' -AsSecureString)).Password
        'smtp-password' = [System.Net.NetworkCredential]::new('', (Read-Host 'SMTP password or app password' -AsSecureString)).Password
    }
}
if ($secret.stringData['slack-webhook'] -notmatch '^https://hooks\.slack\.com/services/' -or
    [string]::IsNullOrWhiteSpace($secret.stringData['smtp-password'])) {
    throw 'An HTTPS Slack Incoming Webhook and SMTP password are required.'
}

$secret | ConvertTo-Json -Depth 12 -Compress | kubectl --context $Context apply --server-side -f -
if ($LASTEXITCODE -ne 0) { throw 'Creating the Kubernetes Secret failed.' }
$route | ConvertTo-Json -Depth 12 -Compress | kubectl --context $Context apply -f -
if ($LASTEXITCODE -ne 0) { throw 'Creating the AlertmanagerConfig failed.' }
