# Prints all web ports DSH desktop or CLI (node) servers listen on, one per line.
# The bridge filters the cookie-minting port and probes the rest with the minted cookie.
$procs = Get-CimInstance Win32_Process -Filter "Name='DeepSeek Harness.exe' OR Name='node.exe'" |
  Where-Object {
    ($_.Name -eq 'DeepSeek Harness.exe' -and $_.CommandLine -match 'desktop-host') -or
    ($_.Name -eq 'node.exe' -and $_.CommandLine -match '@deepseek-ai[\\/]dsh[\\/]lib[\\/]bin\.js"?\s+(web\b|--profile[=\s]+web\b)')
  }
$procIds = @($procs | ForEach-Object { [int]$_.ProcessId } | Sort-Object -Unique)
if ($procIds.Count -gt 0) {
  $netstat = netstat -ano
  $ports = @()
  foreach ($procId in $procIds) {
    $ports += @($netstat | Select-String ("LISTENING\s+" + $procId + "$") | ForEach-Object {
      $cols = ($_.ToString().Trim() -split '\s+')
      [int](($cols[1] -split ':')[-1])
    })
  }
  $ports | Sort-Object -Unique
}
