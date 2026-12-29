# ==============================================================================
# StitchStories Failsafe Deployment & Git Sync Script
# Repo: https://github.com/yds-design/StitchStories
# ==============================================================================
#
# HOW IT PROTECTS YOUR FILES & SECRETS:
#   - Your working folder ALWAYS stays on `main` (never switches branches,
#     never deletes source files, never silently stashes uncommitted edits).
#   - Runs a strict SECURITY PRE-FLIGHT SCAN before committing/pushing:
#     blocks API keys (.secrets.json, .env*), app-settings.json, consent logs,
#     local media files (mp4/mov/m4a/mp3/wav), and any file larger than 5 MB.
#   - Runs `npm run typecheck`, `npm run build`, and verifies required Next.js
#     + Remotion artifacts BEFORE touching GitHub.
#   - Supports an optional `-PushReleaseTag` or `-IncludeReleaseBranch` using an
#     isolated temporary `git worktree` in %TEMP% (same pattern as UtilPOD).
#
# ------------------------------------------------------------------------------
# QUICK START — COMMON COMMANDS (Run from C:\Users\Vishal\Projects\FacelessYouTube)
# ------------------------------------------------------------------------------
#
# 1) STANDARD SYNC & PUSH (verify, build, commit & push `main` to GitHub):
#    .\deploy.ps1
#
# 2) DRY RUN (typecheck, build, security & artifact checks ONLY — no SSH/push):
#    .\deploy.ps1 -DryRun
#
# 3) CUSTOM COMMIT MESSAGE:
#    .\deploy.ps1 -CommitMessage "feat: add per-scene media upload"
#
# 4) PUSH ONLY EXISTING COMMITS (do NOT stage/commit new working changes):
#    .\deploy.ps1 -SkipMainCommit
#
# 5) OFFLINE BUILD CHECK (when GitHub is unreachable):
#    .\deploy.ps1 -AllowOfflineBuild
#
# 6) INCLUDE ISOLATED `release` BRANCH SNAPSHOT (via %TEMP% git worktree):
#    .\deploy.ps1 -IncludeReleaseBranch
#
# 7) START OR RESTART STITCHSTORIES LOCALLY AFTER BUILD:
#    .\deploy.ps1 -StartServer             # starts `npm run start` on port 3000
#    .\deploy.ps1 -RestartServer           # stops existing listener on port 3000, then starts
#    .\deploy.ps1 -DryRun -StartServer     # build + run locally (no GitHub push)
#
# 8) CUSTOM SSH KEY OR REMOTE URL:
#    .\deploy.ps1 -SshKeyPath "$env:USERPROFILE\.ssh\id_ed25519_utilpod" `
#                 -RemoteUrl "git@github-utilpod:yds-design/StitchStories.git"
#
# ------------------------------------------------------------------------------
# FIRST-TIME SETUP NOTE:
#   If repo https://github.com/yds-design/StitchStories does not exist yet:
#     Option A: Create an empty repo named "StitchStories" under `yds-design`
#               at https://github.com/new (do NOT add README/.gitignore)
#     Option B: Run `gh auth login`, then:
#               gh repo create yds-design/StitchStories --private --source . --push
# ==============================================================================
param(
    [switch]$AllowOfflineBuild,
    [switch]$DryRun,
    [switch]$SkipMainCommit,
    [switch]$IncludeReleaseBranch,
    [switch]$StartServer,
    [switch]$RestartServer,
    [int]$Port = 3000,
    [string]$CommitMessage = "chore: sync StitchStories source",
    [string]$RemoteUrl = "git@github-utilpod:yds-design/StitchStories.git",
    [string]$SshKeyPath = (Join-Path $env:USERPROFILE ".ssh\id_ed25519_utilpod"),
    [int]$MaxFileSizeMB = 5
)

$ErrorActionPreference = "Stop"
$RepoRoot = if ($PSScriptRoot) { $PSScriptRoot } else { Get-Location }
Set-Location $RepoRoot

function Invoke-GitRaw {
    param(
        [Parameter(Mandatory = $true)][string[]]$GitArgs,
        [string]$WorkDir = $RepoRoot
    )
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        & git -C $WorkDir -c core.safecrlf=false @GitArgs | Out-Host
        return [int]$LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevEap
    }
}

function Get-GitLines {
    param(
        [Parameter(Mandatory = $true)][string[]]$GitArgs,
        [string]$WorkDir = $RepoRoot
    )
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $out = @(& git -C $WorkDir -c core.safecrlf=false @GitArgs 2>$null)
        if ($LASTEXITCODE -ne 0) { return ,@() }
        return ,@($out | ForEach-Object { [string]$_ })
    } finally {
        $ErrorActionPreference = $prevEap
    }
}

function Invoke-GitWithRetry {
    param(
        [Parameter(Mandatory = $true)][string[]]$GitArgs,
        [string]$WorkDir = $RepoRoot,
        [int]$Retries = 3,
        [int]$DelaySeconds = 2
    )
    $code = 1
    for ($attempt = 1; $attempt -le $Retries; $attempt++) {
        $code = Invoke-GitRaw -GitArgs $GitArgs -WorkDir $WorkDir
        if ($code -eq 0) { return }
        if ($attempt -lt $Retries) {
            Write-Host "git $($GitArgs -join ' ') failed (exit $code). Retrying in ${DelaySeconds}s ($attempt/$Retries)..." -ForegroundColor Yellow
            Start-Sleep -Seconds $DelaySeconds
        }
    }
    throw "Git command failed (exit $code): git $($GitArgs -join ' ')"
}

function Test-GitHubReachable {
    $prevProgress = $ProgressPreference
    $ProgressPreference = "SilentlyContinue"
    try {
        $dns = Resolve-DnsName -Name "github.com" -Type A -ErrorAction Stop
        if (-not $dns) { return $false }
        $tcp = Test-NetConnection -ComputerName "github.com" -Port 22 -InformationLevel Quiet -WarningAction SilentlyContinue
        return [bool]$tcp
    } catch {
        return $false
    } finally {
        $ProgressPreference = $prevProgress
    }
}

function Assert-NoForbiddenStagedFiles {
    $staged = Get-GitLines -GitArgs @("diff", "--cached", "--name-only")
    if ($staged.Count -eq 0) {
        Write-Host "Secret/size check skipped (no staged files)." -ForegroundColor DarkGray
        return
    }

    $blockedPatterns = @(
        '(^|/)\.env($|\.)',
        '(^|/)\.secrets\.json$',
        '(^|/)config/app-settings\.json$',
        '(^|/)content/',
        '(^|/)SocialMedia/',
        '(^|/)out/',
        '\.(mp4|mov|webm|mkv|m4v|m4a|mp3|wav|aac|ogg|flac|aup3)$',
        '(^|/)\.consent-log\.json$',
        '(^|/)\.pipeline-state\.json$',
        '(^|/)\.render-status\.json$'
    )

    $violations = @()
    foreach ($f in $staged) {
        foreach ($pat in $blockedPatterns) {
            if ($f -match $pat) {
                $violations += "BLOCKED PATTERN: $f"
                break
            }
        }
        if (Test-Path $f) {
            $item = Get-Item -LiteralPath $f -ErrorAction SilentlyContinue
            if ($item -and -not $item.PSIsContainer) {
                $mb = $item.Length / 1MB
                if ($mb -gt $MaxFileSizeMB) {
                    $violations += "EXCEEDS ${MaxFileSizeMB}MB ($([math]::Round($mb, 2)) MB): $f"
                }
            }
        }
    }

    if ($violations.Count -gt 0) {
        Write-Host ""
        Write-Host "SECURITY / SIZE GATE BLOCKED COMMIT:" -ForegroundColor Red
        $violations | ForEach-Object { Write-Host "  - $_" -ForegroundColor Yellow }
        throw "Forbidden file(s) staged. Unstage or update .gitignore before retrying."
    }

    Write-Host "Security & file-size gate passed ($($staged.Count) staged file(s) checked)." -ForegroundColor Green
}

function Assert-BuildArtifacts {
    $required = @(
        "package.json",
        "next.config.ts",
        "src\remotion\index.ts",
        "src\remotion\CityVideo.tsx",
        "scripts\render.ts",
        ".next\BUILD_ID",
        ".next\routes-manifest.json"
    )
    $missing = @()
    foreach ($file in $required) {
        if (-not (Test-Path $file)) {
            $missing += $file
        }
    }
    if ($missing.Count -gt 0) {
        Write-Host "Build verification failed. Missing required artifacts:" -ForegroundColor Red
        $missing | ForEach-Object { Write-Host "  - $_" -ForegroundColor Yellow }
        throw "Required build artifacts missing. Aborting safely before any git push."
    }
    Write-Host "Build verification passed ($($required.Count)/$($required.Count) required artifacts present)." -ForegroundColor Green
}

# ==============================================================================
# Step 1: Ensure git repo exists and is safely on `main`
# ==============================================================================
if (-not (Test-Path ".git")) {
    Write-Host "Initializing git repository on branch 'main'..." -ForegroundColor Cyan
    Invoke-GitWithRetry -GitArgs @("init", "-b", "main")
}

$branchLines = Get-GitLines -GitArgs @("rev-parse", "--abbrev-ref", "HEAD")
$currentBranch = if ($branchLines.Count -gt 0) { $branchLines[0].Trim() } else { "" }
if ($currentBranch -ne "main" -and $currentBranch -ne "HEAD" -and $currentBranch -ne "") {
    throw "Working folder is on branch '$currentBranch' instead of 'main'. Run 'git checkout main' and re-run .\deploy.ps1."
}

# Ensure origin remote is configured
$existingOrigin = @(Get-GitLines -GitArgs @("remote", "get-url", "origin"))
if ($existingOrigin.Count -eq 0) {
    Write-Host "Adding remote 'origin' -> $RemoteUrl" -ForegroundColor Cyan
    Invoke-GitWithRetry -GitArgs @("remote", "add", "origin", $RemoteUrl)
} elseif (([string]$existingOrigin[0]).Trim() -ne $RemoteUrl) {
    Write-Warning "Remote 'origin' currently points to '$(([string]$existingOrigin[0]).Trim())' (expected '$RemoteUrl'). Leaving unchanged."
}

# Unstage duplicate uppercase Deploy.ps1 / Deploy.txt if ever accidentally staged
$stagedFiles = Get-GitLines -GitArgs @("diff", "--cached", "--name-only")
foreach ($dup in @("Deploy.ps1", "Deploy.txt")) {
    if ($stagedFiles -contains $dup) {
        Write-Host "Unstaging duplicate '$dup' (canonical script is lowercase 'deploy.ps1')..." -ForegroundColor Yellow
        Invoke-GitRaw -GitArgs @("restore", "--staged", $dup) | Out-Null
    }
}

# ==============================================================================
# Step 2: Check SSH key & GitHub connectivity
# ==============================================================================
$isOnline = $false
$remoteRepoExists = $false

if (-not $DryRun) {
    Start-Service ssh-agent -ErrorAction SilentlyContinue
    if (-not (Test-Path $SshKeyPath)) {
        throw "SSH key not found at $SshKeyPath. Pass -SshKeyPath or generate an ed25519 key."
    }
    ssh-add $SshKeyPath | Out-Null
    $env:GIT_SSH_COMMAND = "ssh -i `"$($SshKeyPath -replace '\\', '/')`" -o IdentitiesOnly=yes"

    $isOnline = Test-GitHubReachable
    if (-not $isOnline) {
        Clear-DnsClientCache -ErrorAction SilentlyContinue
        $isOnline = Test-GitHubReachable
    }
    if (-not $isOnline) {
        $msg = "Cannot resolve or reach github.com on port 22. Check internet, VPN/proxy, or DNS."
        if ($AllowOfflineBuild) {
            Write-Warning "$msg Continuing with local build only (-AllowOfflineBuild)."
        } else {
            throw "$msg Aborting before any git operations."
        }
    } else {
        $lsCode = Invoke-GitRaw -GitArgs @("ls-remote", "--exit-code", "origin")
        if ($lsCode -eq 0 -or $lsCode -eq 2) {
            $remoteRepoExists = $true
        } else {
            Write-Host ""
            Write-Host "REMOTE REPO NOT FOUND OR NOT ACCESSIBLE: $RemoteUrl" -ForegroundColor Red
            Write-Host "Create an empty repo named 'StitchStories' under 'yds-design' at:" -ForegroundColor Yellow
            Write-Host "  https://github.com/new" -ForegroundColor Cyan
            Write-Host "Or authenticate GitHub CLI and create it automatically:" -ForegroundColor Yellow
            Write-Host "  gh auth login" -ForegroundColor Cyan
            Write-Host "  gh repo create yds-design/StitchStories --private --source . --push" -ForegroundColor Cyan
            if ($AllowOfflineBuild) {
                Write-Warning "Continuing local build & verification only (-AllowOfflineBuild)."
            } else {
                throw "Aborting push safely because remote repository is not ready yet."
            }
        }
    }
} else {
    Write-Host "[DryRun] Skipping SSH/network checks and all git push operations." -ForegroundColor Cyan
}

# ==============================================================================
# Step 3: Safe remote sync check on `main` (NO forced resets, NO silent stashes)
# ==============================================================================
if ($isOnline -and $remoteRepoExists -and -not $DryRun) {
    $hasHead = (Invoke-GitRaw -GitArgs @("rev-parse", "--verify", "--quiet", "HEAD")) -eq 0
    $fetchCode = Invoke-GitRaw -GitArgs @("fetch", "origin", "main")
    $hasRemoteMain = (Invoke-GitRaw -GitArgs @("show-ref", "--verify", "--quiet", "refs/remotes/origin/main")) -eq 0

    if ($fetchCode -eq 0 -and $hasRemoteMain -and $hasHead) {
        $behindLines = Get-GitLines -GitArgs @("rev-list", "--count", "HEAD..origin/main")
        $behindCount = if ($behindLines.Count -gt 0) { [int]$behindLines[0].Trim() } else { 0 }

        if ($behindCount -gt 0) {
            $dirtyTracked = Get-GitLines -GitArgs @("status", "--porcelain", "--untracked-files=no")
            if ($dirtyTracked.Count -gt 0) {
                Write-Host "Remote 'origin/main' is $behindCount commit(s) ahead and you have local edits:" -ForegroundColor Red
                $dirtyTracked | ForEach-Object { Write-Host "  $_" -ForegroundColor Yellow }
                throw "Commit your local edits first (no files touched or stashed), then re-run .\deploy.ps1."
            }
            Invoke-GitWithRetry -GitArgs @("pull", "--ff-only", "origin", "main")
        }
    }
}

# ==============================================================================
# Step 4: Ensure dependencies, typecheck & production build
# ==============================================================================
if (-not (Test-Path "node_modules\.bin\next.cmd")) {
    Write-Host "Installing dependencies..." -ForegroundColor Yellow
    npm install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "npm install failed. Aborting deployment." }
}

Write-Host "Running TypeScript check (npm run typecheck)..." -ForegroundColor Cyan
npm run typecheck
if ($LASTEXITCODE -ne 0) {
    throw "Typecheck failed. No files were committed or pushed."
}

Write-Host "Building StitchStories (npm run build)..." -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) {
    throw "Build failed. No files were committed or pushed."
}

Assert-BuildArtifacts

# ==============================================================================
# Step 5: Dry-run security & size preview OR safe commit & push to `main`
# ==============================================================================
function Invoke-LiveServerAction {
    $url = "http://localhost:$Port"
    Write-Host ""
    Write-Host "----------------------------------------------------------------------" -ForegroundColor DarkGray
    if ($StartServer -or $RestartServer) {
        $existingConns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
        if ($existingConns) {
            if ($RestartServer) {
                $pids = $existingConns | Select-Object -ExpandProperty OwningProcess -Unique
                foreach ($procId in $pids) {
                    Write-Host "Stopping existing process on port $Port (PID $procId)..." -ForegroundColor Yellow
                    Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
                }
                Start-Sleep -Seconds 1
            } else {
                Write-Host "StitchStories is already running at $url" -ForegroundColor Green
                Write-Host "Hard-refresh your browser (Ctrl+Shift+R) to see the latest StitchStories build!" -ForegroundColor Cyan
                Write-Host "(Tip: pass -RestartServer to stop and relaunch automatically.)" -ForegroundColor DarkGray
                return
            }
        }
        Write-Host "Starting StitchStories at $url ..." -ForegroundColor Cyan
        Write-Host "Open $url and press Ctrl+Shift+R (hard refresh) to see StitchStories live!" -ForegroundColor Yellow
        Write-Host "----------------------------------------------------------------------" -ForegroundColor DarkGray
        $env:PORT = "$Port"
        npm run start
    } else {
        Write-Host "To see StitchStories live:" -ForegroundColor Cyan
        Write-Host "  1. Run:  npm run start  (or re-run with .\deploy.ps1 -StartServer / -RestartServer)" -ForegroundColor White
        Write-Host "  2. Open: $url" -ForegroundColor White
        Write-Host "  3. Press Ctrl+Shift+R (hard refresh) in your browser to clear cached assets!" -ForegroundColor Yellow
        Write-Host "----------------------------------------------------------------------" -ForegroundColor DarkGray
    }
}

if ($DryRun) {
    Invoke-GitRaw -GitArgs @("add", "-A", "-n") | Out-Null
    Write-Host "[DryRun] Verification complete! No commits or pushes were performed." -ForegroundColor Yellow
    Invoke-LiveServerAction
    return
}

if (-not $isOnline -or -not $remoteRepoExists) {
    Write-Host "Local typecheck & build succeeded. Push skipped (offline or remote repo not created yet)." -ForegroundColor Yellow
    Invoke-LiveServerAction
    return
}

if (-not $SkipMainCommit) {
    Invoke-GitWithRetry -GitArgs @("add", "-A")

    # Never commit duplicate uppercase Deploy.ps1 / Deploy.txt
    foreach ($dup in @("Deploy.ps1", "Deploy.txt")) {
        $isStaged = (Get-GitLines -GitArgs @("diff", "--cached", "--name-only")) -contains $dup
        if ($isStaged) {
            Invoke-GitRaw -GitArgs @("restore", "--staged", $dup) | Out-Null
        }
    }

    Assert-NoForbiddenStagedFiles

    $hasMainChanges = (Get-GitLines -GitArgs @("diff", "--cached", "--name-only")).Count -gt 0
    if ($hasMainChanges) {
        Invoke-GitWithRetry -GitArgs @("commit", "-m", $CommitMessage)
    } else {
        Write-Host "No new source changes to commit on main." -ForegroundColor DarkGray
    }
}

Invoke-GitWithRetry -GitArgs @("push", "-u", "origin", "main")
Write-Host "Pushed StitchStories cleanly to origin/main ($RemoteUrl)." -ForegroundColor Green

# ==============================================================================
# Step 6: Optional isolated %TEMP% worktree snapshot to `release` branch
# ==============================================================================
if ($IncludeReleaseBranch) {
    $worktreeDir = Join-Path $env:TEMP ("stitchstories_release_wt_" + [Guid]::NewGuid().ToString("N").Substring(0, 8))
    Write-Host "Preparing isolated release worktree at $worktreeDir ..." -ForegroundColor Cyan
    try {
        Invoke-GitRaw -GitArgs @("worktree", "prune") | Out-Null
        $hasRemoteRelease = (Invoke-GitRaw -GitArgs @("show-ref", "--verify", "--quiet", "refs/remotes/origin/release")) -eq 0
        if ($hasRemoteRelease) {
            Invoke-GitWithRetry -GitArgs @("fetch", "origin", "release")
            Invoke-GitWithRetry -GitArgs @("worktree", "add", "-B", "release", $worktreeDir, "origin/release")
        } else {
            Invoke-GitWithRetry -GitArgs @("worktree", "add", "--orphan", "-b", "release", $worktreeDir)
        }

        Get-ChildItem -Path $worktreeDir -Force | Where-Object { $_.Name -ne ".git" } | Remove-Item -Recurse -Force

        # Copy clean app source + metadata (excludes node_modules, .next, content, out, secrets)
        $includeItems = @("src", "scripts", "package.json", "package-lock.json", "next.config.ts", "postcss.config.mjs", "tsconfig.json", "README.md", ".gitignore")
        foreach ($item in $includeItems) {
            if (Test-Path (Join-Path $RepoRoot $item)) {
                Copy-Item -Path (Join-Path $RepoRoot $item) -Destination (Join-Path $worktreeDir $item) -Recurse -Force
            }
        }

        Invoke-GitWithRetry -GitArgs @("add", "-A") -WorkDir $worktreeDir
        $hasRelChanges = (Get-GitLines -GitArgs @("status", "--porcelain") -WorkDir $worktreeDir).Count -gt 0
        if ($hasRelChanges) {
            Invoke-GitWithRetry -GitArgs @("commit", "-m", "release: sync StitchStories snapshot") -WorkDir $worktreeDir
            Invoke-GitWithRetry -GitArgs @("push", "-u", "origin", "release") -WorkDir $worktreeDir
            Write-Host "Pushed clean snapshot to origin/release." -ForegroundColor Green
        } else {
            Write-Host "Release branch already up to date." -ForegroundColor DarkGray
        }
    } finally {
        if (Test-Path $worktreeDir) {
            Invoke-GitRaw -GitArgs @("worktree", "remove", "--force", $worktreeDir) | Out-Null
            if (Test-Path $worktreeDir) {
                Remove-Item -Recurse -Force $worktreeDir -ErrorAction SilentlyContinue
            }
        }
        Invoke-GitRaw -GitArgs @("worktree", "prune") | Out-Null
    }
}

$tz = ((Get-TimeZone).StandardName -split ' ' | ForEach-Object { $_[0] }) -join ''
Write-Host ""
Write-Host "Deployment Date: $((Get-Date -Format 'dd-MMM-yyyy, HH:mm tt').ToUpper()) $tz" -ForegroundColor Yellow
Write-Host "Done! Working folder stayed safely on 'main'. Remote: $RemoteUrl" -ForegroundColor Green
Invoke-LiveServerAction
