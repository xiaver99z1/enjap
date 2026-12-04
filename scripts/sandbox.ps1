<#
.SYNOPSIS
Helper script to manage the Enjap AI Docker sandbox on Windows.
#>
param(
  [Parameter(Position = 0)]
  [ValidateSet("build", "up", "shell", "exec", "down", "status")]
  [string]$Action = "up",

  [Parameter(Position = 1, ValueFromRemainingArguments = $true)]
  [string[]]$CommandArgs
)

$ErrorActionPreference = "Stop"
$ComposeFile = "docker-compose.sandbox.yml"

function Assert-DockerRunning {
  docker info --format "{{.ServerVersion}}" 2>$null | Out-Null
  if ($LASTEXITCODE -ne 0) {
    Write-Error "Docker daemon is not running. Start Docker Desktop and try again."
    exit 1
  }
}

Assert-DockerRunning

switch ($Action) {
  "build" {
    docker compose -f $ComposeFile build
  }
  "up" {
    docker compose -f $ComposeFile up -d --build
  }
  "shell" {
    docker compose -f $ComposeFile up -d
    docker compose -f $ComposeFile exec sandbox bash
  }
  "exec" {
    if (-not $CommandArgs -or $CommandArgs.Count -eq 0) {
      Write-Error "Provide a command to run, e.g.: .\scripts\sandbox.ps1 exec pnpm test"
      exit 1
    }
    docker compose -f $ComposeFile up -d
    $joined = $CommandArgs -join " "
    docker compose -f $ComposeFile exec sandbox bash -lc $joined
  }
  "down" {
    docker compose -f $ComposeFile down
  }
  "status" {
    docker compose -f $ComposeFile ps
  }
}
