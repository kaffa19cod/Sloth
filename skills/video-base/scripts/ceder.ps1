# El Chrome de un render cede el paso a lo que el usuario tenga abierto, en Windows. Lo corre `cederPaso` de equipo.cjs:
#
#   powershell -File ceder.ps1 -Padre <pid del node que renderiza>
#
# Chrome pone su proceso de la tarjeta por encima de lo normal (AboveNormal) y, con la tarjeta llena, el escritorio y las
# demás ventanas esperan detrás. Aquí baja el suyo y los de sus hijos: el turno del procesador y el de la tarjeta (el de
# D3DKMT, que Windows lleva aparte). Solo toca lo que cuelga de ese node; nada de esto cambia la imagen.
param([Parameter(Mandatory)][int]$Padre)
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -Namespace Fabrica -Name Tarjeta -MemberDefinition '[DllImport("gdi32.dll")] public static extern int D3DKMTSetProcessSchedulingPriorityClass(IntPtr proceso, int clase);'
$todos = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name
$cola = @($Padre)
$chrome = @()
while ($cola.Count) {
  $hijos = @($todos | Where-Object { $cola -contains $_.ParentProcessId -and $_.ProcessId -ne $_.ParentProcessId })
  $chrome += @($hijos | Where-Object { $_.Name -match '^(chrome|msedge)' })
  $cola = @($hijos | ForEach-Object { $_.ProcessId })
}
$bajados = 0
foreach ($c in $chrome) {
  $p = Get-Process -Id $c.ProcessId
  if (-not $p) { continue }
  $p.PriorityClass = 'BelowNormal'
  # 1: por debajo de lo normal (0 es solo con la tarjeta libre, y ahí un juego abierto pararía el render).
  if ([Fabrica.Tarjeta]::D3DKMTSetProcessSchedulingPriorityClass($p.Handle, 1) -eq 0) { $bajados++ }
}
$bajados
