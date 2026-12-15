$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $project
try {
    New-Item -ItemType Directory -Path dist -Force | Out-Null
    $files = @(
        'compose.yaml', 'api/Dockerfile', 'api/.dockerignore',
        'api/go.mod', 'api/go.sum', 'api/mariadb.sql',
        'deploy/production.env.example', 'deploy/Caddyfile.example', 'deploy/README.md'
    )
    foreach ($source in Get-ChildItem -LiteralPath api -File -Filter '*.go') {
        if ($source.Name -notlike '*_test.go') { $files += "api/$($source.Name)" }
    }
    tar.exe -czf dist/match-mates-vps.tar.gz @files
    if ($LASTEXITCODE -ne 0) { throw 'Packaging failed' }
    Get-FileHash -Algorithm SHA256 -LiteralPath dist/match-mates-vps.tar.gz
} finally {
    Pop-Location
}
