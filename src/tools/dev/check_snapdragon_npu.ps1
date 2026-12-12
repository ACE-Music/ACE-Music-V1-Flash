[CmdletBinding()]
param (
    [Parameter(Mandatory)]
    [string] $Models,

    [string] $Python = 'python',
    [string] $Device = 'HTP0',
    [ValidateSet('CPU', 'HTP0')]
    [string] $AudioDevice = 'CPU',
    [string] $OutputDirectory = 'runs/snapdragon'
)

$ErrorActionPreference = 'Stop'
$previousProfile = $env:GGML_HEXAGON_PROFILE
$previousDevice = $env:ACEMUSIC_CPP_LM_DEVICE
$env:GGML_HEXAGON_PROFILE = '1'
$env:ACEMUSIC_CPP_LM_DEVICE = $Device
try {
    $result = & $Python -m acemusic.generate --backend cpp --lm-backend cpp --audio-device $AudioDevice --draft-text 0 --draft-music 0 --staged --models $Models --duration 12 --seed 42 --caption 'Quiet instrumental piano, no vocals' --quiet --out $OutputDirectory
    if ($LASTEXITCODE -ne 0) {
        throw "Generation failed. See the session logs under $OutputDirectory."
    }
} finally {
    $env:GGML_HEXAGON_PROFILE = $previousProfile
    $env:ACEMUSIC_CPP_LM_DEVICE = $previousDevice
}

$summary = ($result -join [Environment]::NewLine) | ConvertFrom-Json
$wave = Join-Path $summary.session 'music.wav'
if ($summary.samples -le 0 -or -not (Test-Path -LiteralPath $wave -PathType Leaf) -or
    (Get-Item -LiteralPath $wave).Length -le 44) {
    throw "Generation did not produce a non-empty audio result in $($summary.session)."
}

$lmLog = Join-Path $summary.session 'logs/lm.log'
$profilePattern = 'ggml-hex: ' + [regex]::Escape($Device) + ' profile-op .+ cycles [1-9][0-9]*'
if (-not (Select-String -LiteralPath $lmLog -Pattern $profilePattern -Quiet)) {
    throw "The language model produced audio but reported no executed Hexagon operations. See $lmLog."
}

if ($AudioDevice -ne 'CPU') {
    $audioLog = Join-Path $summary.session 'logs/audio.log'
    $audioProfilePattern = 'ggml-hex: ' + [regex]::Escape($AudioDevice) + ' profile-op .+ cycles [1-9][0-9]*'
    if (-not (Select-String -LiteralPath $audioLog -Pattern $audioProfilePattern -Quiet)) {
        throw "The audio worker reported no executed Hexagon operations. See $audioLog."
    }
}

Write-Output "Hexagon profile confirmed LM execution. Generated $($summary.samples) samples at $wave."
