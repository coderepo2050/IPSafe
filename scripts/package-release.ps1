<#
.SYNOPSIS
  Packages the IPSafe frontend: a source zip for audit review and, optionally,
  an npm build zip.

.DESCRIPTION
  Source package (default)
    Every file Git would commit: tracked files plus new files that .gitignore
    does not exclude. node_modules/, dist/, cleanup/, release/ and real .env
    files are never included. A MANIFEST.txt with the commit id and a SHA-256
    hash for every file goes inside the zip, and a .sha256 file for the zip
    itself goes next to it.

  Build package (-Build)
    Runs npm ci (unless -SkipInstall) and npm run build, then zips what is
    needed to run the app: dist/, package.json, package-lock.json, .nvmrc,
    .env.example, migrations/, scripts/, data/, database/ and a DEPLOY.txt.

  Output goes to release\ in the project folder (ignored by Git). Each zip
  unpacks into one folder with the same name as the zip.

.PARAMETER Build
  Also install packages, run the npm build and create the build zip.

.PARAMETER SkipInstall
  With -Build: use the existing node_modules instead of running npm ci.

.PARAMETER RunChecks
  With -Build: run "npm run check" (tsc) and "npm run test:unit" before building.

.PARAMETER SkipSource
  Do not create the source zip (useful with -Build).

.PARAMETER OutputDir
  Where to write the zips. Default: <project>\release

.PARAMETER Name
  Name prefix for the zips. Default: IPSafe-frontend

.EXAMPLE
  .\scripts\package-release.ps1
  Source zip only.

.EXAMPLE
  .\scripts\package-release.ps1 -Build
  Source zip, then npm ci + npm run build + build zip.

.EXAMPLE
  .\scripts\package-release.ps1 -Build -SkipInstall -SkipSource
  Rebuild with the current node_modules and create only the build zip.
#>
[CmdletBinding()]
param(
    [switch]$Build,
    [switch]$SkipInstall,
    [switch]$RunChecks,
    [switch]$SkipSource,
    [string]$OutputDir,
    [string]$Name = 'IPSafe-frontend'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem

$Root = Split-Path -Parent $PSScriptRoot
if (-not $OutputDir) { $OutputDir = Join-Path $Root 'release' }
$OutputDir = [System.IO.Path]::GetFullPath($OutputDir)

# Folders and files that must never be packaged, whatever Git says.
$ExcludedDirs = @('node_modules', 'dist', 'cleanup', 'release', '.git')

function Write-Step([string]$Message) {
    Write-Host ''
    Write-Host "==> $Message" -ForegroundColor Cyan
}

function Test-Excluded([string]$RelPath) {
    $parts = @($RelPath -split '[\\/]')
    for ($i = 0; $i -lt $parts.Count - 1; $i++) {
        if ($ExcludedDirs -contains $parts[$i]) { return $true }
    }
    $leaf = $parts[-1]
    # Real env files carry secrets; only the *.env.example templates are allowed.
    if ($leaf -match '^\.env(\..+)?$' -and $leaf -ne '.env.example') { return $true }
    return $false
}

function Invoke-Git([string[]]$GitArgs) {
    $prev = [Console]::OutputEncoding
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    try {
        $out = & git -C $Root -c core.quotepath=off @GitArgs
        if ($LASTEXITCODE -ne 0) { throw "git $($GitArgs -join ' ') failed (exit $LASTEXITCODE)" }
        return $out
    } finally {
        [Console]::OutputEncoding = $prev
    }
}

function Get-GitInfo {
    $info = @{ Available = $false; Commit = 'n/a'; Branch = 'n/a'; Dirty = 'unknown' }
    if ((Get-Command git -ErrorAction SilentlyContinue) -and (Test-Path (Join-Path $Root '.git'))) {
        $info.Available = $true
        $info.Commit = (Invoke-Git @('rev-parse', '--short', 'HEAD')) | Select-Object -First 1
        $info.Branch = (Invoke-Git @('rev-parse', '--abbrev-ref', 'HEAD')) | Select-Object -First 1
        $status = Invoke-Git @('status', '--porcelain')
        if ($status) { $info.Dirty = 'yes (uncommitted changes are included)' } else { $info.Dirty = 'no' }
    }
    return $info
}

function Get-SourceFiles([hashtable]$Git) {
    if ($Git.Available) {
        $list = Invoke-Git @('ls-files', '--cached', '--others', '--exclude-standard')
    } else {
        Write-Warning 'Git not available: using the built-in exclusion list instead of .gitignore.'
        $list = Get-ChildItem -Path $Root -Recurse -File -Force |
            ForEach-Object { $_.FullName.Substring($Root.Length + 1) }
    }
    $files = foreach ($rel in $list) {
        if (-not $rel) { continue }
        $rel = $rel -replace '/', '\'
        if (Test-Excluded $rel) { continue }
        # ls-files --cached still lists tracked files deleted from disk.
        if (-not (Test-Path -LiteralPath (Join-Path $Root $rel) -PathType Leaf)) { continue }
        $rel
    }
    return @($files | Sort-Object -Unique)
}

function Get-FilesUnder([string[]]$RelPaths) {
    $result = foreach ($rel in $RelPaths) {
        $full = Join-Path $Root $rel
        if (Test-Path -LiteralPath $full -PathType Leaf) {
            $rel
        } elseif (Test-Path -LiteralPath $full -PathType Container) {
            Get-ChildItem -LiteralPath $full -Recurse -File -Force |
                ForEach-Object { $_.FullName.Substring($Root.Length + 1) }
        } else {
            Write-Warning "Not found, skipped: $rel"
        }
    }
    return @($result | Where-Object { -not (Test-Excluded ($_ -replace '^dist\\', '')) } | Sort-Object -Unique)
}

function New-Manifest([string]$Title, [hashtable]$Git, [string[]]$RelPaths, [string]$Version) {
    $sb = New-Object System.Text.StringBuilder
    [void]$sb.AppendLine($Title)
    [void]$sb.AppendLine(('-' * $Title.Length))
    [void]$sb.AppendLine("Version   : $Version")
    [void]$sb.AppendLine("Commit    : $($Git.Commit) (branch $($Git.Branch))")
    [void]$sb.AppendLine("Uncommitted changes: $($Git.Dirty)")
    [void]$sb.AppendLine("Created   : $((Get-Date).ToString('yyyy-MM-dd HH:mm:ss zzz'))")
    [void]$sb.AppendLine("Files     : $($RelPaths.Count)")
    [void]$sb.AppendLine('')
    [void]$sb.AppendLine('SHA-256                                                           Path')
    foreach ($rel in $RelPaths) {
        $hash = (Get-FileHash -LiteralPath (Join-Path $Root $rel) -Algorithm SHA256).Hash.ToLower()
        [void]$sb.AppendLine("$hash  $($rel -replace '\\', '/')")
    }
    return $sb.ToString()
}

function New-Package([string]$BaseName, [string[]]$RelPaths, [hashtable]$ExtraTextFiles) {
    $zipPath = Join-Path $OutputDir "$BaseName.zip"
    if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }

    $stream = [System.IO.File]::Open($zipPath, [System.IO.FileMode]::CreateNew)
    try {
        $zip = New-Object System.IO.Compression.ZipArchive($stream, [System.IO.Compression.ZipArchiveMode]::Create)
        try {
            foreach ($rel in $RelPaths) {
                # Forward slashes so the zip unpacks correctly on Linux too.
                $entry = "$BaseName/" + ($rel -replace '\\', '/')
                [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                    $zip, (Join-Path $Root $rel), $entry, [System.IO.Compression.CompressionLevel]::Optimal)
            }
            foreach ($key in $ExtraTextFiles.Keys) {
                $e = $zip.CreateEntry("$BaseName/$key", [System.IO.Compression.CompressionLevel]::Optimal)
                $w = New-Object System.IO.StreamWriter($e.Open(), (New-Object System.Text.UTF8Encoding($false)))
                try { $w.Write($ExtraTextFiles[$key]) } finally { $w.Dispose() }
            }
        } finally { $zip.Dispose() }
    } finally { $stream.Dispose() }

    $zipHash = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.ToLower()
    Set-Content -LiteralPath "$zipPath.sha256" -Value "$zipHash  $BaseName.zip" -Encoding ascii
    $sizeMb = [math]::Round((Get-Item -LiteralPath $zipPath).Length / 1MB, 2)
    Write-Host "    $zipPath  ($sizeMb MB, $($RelPaths.Count) files)" -ForegroundColor Green
    return $zipPath
}

function Invoke-Npm([string[]]$NpmArgs) {
    Write-Host "    npm $($NpmArgs -join ' ')"
    Push-Location $Root
    try {
        # npm.cmd avoids npm.ps1, which execution policy may block.
        & npm.cmd @NpmArgs
        if ($LASTEXITCODE -ne 0) { throw "npm $($NpmArgs -join ' ') failed (exit $LASTEXITCODE)" }
    } finally { Pop-Location }
}

# ---------------------------------------------------------------------------

if ($SkipSource -and -not $Build) { throw 'Nothing to do: -SkipSource without -Build.' }

$pkg = Get-Content -LiteralPath (Join-Path $Root 'package.json') -Raw | ConvertFrom-Json
$git = Get-GitInfo
$stamp = Get-Date -Format 'yyyyMMdd-HHmm'
$version = "$($pkg.version)-$($git.Commit)"
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

Write-Host "Project : $Root"
Write-Host "Version : $version   Branch: $($git.Branch)   Uncommitted changes: $($git.Dirty)"
Write-Host "Output  : $OutputDir"

$created = @()

if (-not $SkipSource) {
    Write-Step 'Creating source package for audit review'
    $srcFiles = Get-SourceFiles $git
    $base = "$Name-src-$version-$stamp"
    $manifest = New-Manifest "$Name source package for audit review" $git $srcFiles $version
    $created += New-Package $base $srcFiles @{ 'MANIFEST.txt' = $manifest }
}

if ($Build) {
    Write-Step 'Checking Node.js'
    $nodeVersion = (& node --version) 2>$null
    if (-not $nodeVersion) { throw 'Node.js is not installed or not on PATH.' }
    $wanted = (Get-Content -LiteralPath (Join-Path $Root '.nvmrc') -ErrorAction SilentlyContinue | Select-Object -First 1)
    Write-Host "    node $nodeVersion (.nvmrc: $wanted)"
    if ($wanted -and ($nodeVersion -notmatch "^v$($wanted.Trim())\.")) {
        Write-Warning "Node $nodeVersion does not match .nvmrc ($wanted). package.json allows ^22.12.0 or >=24."
    }

    if ($SkipInstall) {
        if (-not (Test-Path (Join-Path $Root 'node_modules'))) { throw 'node_modules is missing; run without -SkipInstall.' }
        Write-Step 'Skipping npm ci (using existing node_modules)'
    } else {
        Write-Step 'Installing packages from package-lock.json'
        Invoke-Npm @('ci', '--no-audit', '--no-fund')
    }

    if ($RunChecks) {
        Write-Step 'Type check and unit tests'
        Invoke-Npm @('run', 'check')
        Invoke-Npm @('run', 'test:unit')
    }

    Write-Step 'Building (vite build + esbuild server bundle)'
    Invoke-Npm @('run', 'build')
    foreach ($required in @('dist\index.js', 'dist\public\index.html')) {
        if (-not (Test-Path (Join-Path $Root $required))) { throw "Build output missing: $required" }
    }

    Write-Step 'Creating build package'
    $buildFiles = Get-FilesUnder @(
        'dist', 'package.json', 'package-lock.json', '.nvmrc', '.env.example',
        'migrations', 'scripts', 'data', 'database')
    # The packaging script itself is not needed on the server.
    $buildFiles = @($buildFiles | Where-Object { $_ -notmatch '^scripts\\(package-release\.ps1|test-report\\|check-icon-imports\.mjs)' })

    $deploy = @"
$Name build $version
======================================

Contents
  dist\index.js        bundled Node server (Express BFF)
  dist\public\         built web UI served by the server
  migrations\, scripts\, data\, database\   database setup and maintenance

Run it
  1. Install Node.js $($wanted) (see .nvmrc; package.json allows ^22.12.0 or >=24).
  2. Copy .env.example to .env and fill in the values, or set them as
     environment variables / pipeline secrets. Never ship a real .env.
  3. npm ci
       Installs the exact versions from package-lock.json.
       Use the full install, not --omit=dev: dist\index.js loads vite at startup.
  4. npm start
       Runs NODE_ENV=production node dist/index.js (port from PORT / APP_ENV).

Database (first install only)
  npm run db:migrate              main app schema (needs DATABASE_URL)
  node scripts\chat-db-setup.mjs  chat module tables (needs CHAT_DATABASE_URL)
"@
    $base = "$Name-build-$version-$stamp"
    $manifest = New-Manifest "$Name build package" $git $buildFiles $version
    $created += New-Package $base $buildFiles @{ 'MANIFEST.txt' = $manifest; 'DEPLOY.txt' = $deploy }
}

Write-Step 'Done'
foreach ($z in $created) { Write-Host "    $z" -ForegroundColor Green }
