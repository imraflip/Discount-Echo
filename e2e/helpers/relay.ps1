param([int]$Port = 9333)
# Passes Chrome DevTools messages between this script's input and output and Chrome's debug port.
$ErrorActionPreference = 'Stop'
$version = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/json/version" -UseBasicParsing
$socket = New-Object System.Net.WebSockets.ClientWebSocket
$none = [Threading.CancellationToken]::None
$socket.ConnectAsync([Uri]$version.webSocketDebuggerUrl, $none).Wait()
$utf8 = New-Object System.Text.UTF8Encoding($false)
$reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)
$writer = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8)
$buffer = New-Object byte[] 1048576
$message = New-Object System.IO.MemoryStream
$receive = $null
$line = $reader.ReadLineAsync()
while ($socket.State -eq 'Open') {
  if ($receive -eq $null) {
    $receive = $socket.ReceiveAsync((New-Object System.ArraySegment[byte] -ArgumentList @(,$buffer)), $none)
  }
  [void][Threading.Tasks.Task]::WaitAny(@($receive, $line), 200)
  if ($receive.IsCompleted) {
    $result = $receive.Result; $receive = $null
    if ($result.MessageType -eq 'Close') { break }
    $message.Write($buffer, 0, $result.Count)
    if ($result.EndOfMessage) {
      $writer.Write($utf8.GetString($message.ToArray()) + "`n"); $writer.Flush(); $message.SetLength(0)
    }
  }
  if ($line.IsCompleted) {
    if ($line.Result -eq $null) { break }
    $bytes = $utf8.GetBytes($line.Result)
    $socket.SendAsync((New-Object System.ArraySegment[byte] -ArgumentList @(,$bytes)), 'Text', $true, $none).Wait()
    $line = $reader.ReadLineAsync()
  }
}
