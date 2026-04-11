param(
    [string]$ProjectName = $env:COMPOSE_PROJECT_NAME,
    [switch]$Detach,
    [switch]$NoBuild
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$scriptRoot = Split-Path -Parent $PSCommandPath
$repoRoot = Resolve-Path (Join-Path $scriptRoot "..")
Set-Location $repoRoot

if ([string]::IsNullOrWhiteSpace($ProjectName)) {
    # Keep the default stable project name for predictable Docker labels/filters.
    $ProjectName = (Split-Path -Leaf $repoRoot).ToLowerInvariant()
}

$projectLabel = "com.docker.compose.project=$ProjectName"
$builderName = "$ProjectName-builder"

# Ensure compose/buildx commands consistently target this project scope.
$env:COMPOSE_PROJECT_NAME = $ProjectName
$env:BUILDX_BUILDER = $builderName

function Invoke-DockerCleanup {
    param([string]$Phase)

    Write-Host "[cleanup:$Phase] project=$ProjectName" -ForegroundColor Cyan

    # 1) Dangling images only. The latest tagged image is preserved by design.
    docker image prune --force --filter "dangling=true" --filter "label=$projectLabel" | Out-Host

    # 2) Stopped containers only. Running containers are never pruned.
    docker container prune --force --filter "label=$projectLabel" | Out-Host

    # 3) Unused volumes only. Volumes attached to running services are kept.
    docker volume prune --force --filter "label=$projectLabel" | Out-Host

    # 4) Build cache only for this project's dedicated builder instance.
    docker builder prune --force --builder $builderName | Out-Host
}

function Initialize-ProjectBuilder {
    $builders = docker buildx ls --format "{{.Name}}"
    if ($builders -notcontains $builderName) {
        Write-Host "[builder] creating dedicated builder: $builderName" -ForegroundColor Cyan
        docker buildx create --name $builderName --driver docker-container --use | Out-Null
    } else {
        docker buildx use $builderName | Out-Null
    }

    docker buildx inspect $builderName --bootstrap | Out-Null
}

Initialize-ProjectBuilder
Invoke-DockerCleanup -Phase "pre-up"

$composeArgs = @("-p", $ProjectName, "up")
if ($Detach) {
    $composeArgs += "-d"
}
if (-not $NoBuild) {
    $composeArgs += "--build"
}

Write-Host "[compose] docker compose $($composeArgs -join ' ')" -ForegroundColor Green
& docker compose @composeArgs
if ($LASTEXITCODE -ne 0) {
    throw "docker compose up failed with exit code $LASTEXITCODE"
}

Invoke-DockerCleanup -Phase "post-up"
Write-Host "[done] stack is running with automatic cleanup guards." -ForegroundColor Green
