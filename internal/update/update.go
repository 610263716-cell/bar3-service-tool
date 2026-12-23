package update

import (
	"context"

	"github.com/610263716-cell/gitcode-updater/updater"
)

const (
	AppVersion = "0.1.0"
	// Configure your dual-source release repositories here before publishing releases.
	// Both GitCode (domestic) and GitHub (overseas/Africa) are supported with automatic fallback.
	DefaultGitCodeRepo = ""
	DefaultGitHubRepo  = "610263716-cell/bar3-service-tool"
)

// NewService constructs the dual-source auto-updater powered by gitcode-updater v0.2.0.
func NewService(relaunchFn func()) *updater.Service {
	return updater.New(updater.Config{
		CurrentVersion: AppVersion,
		GitCodeRepo:    DefaultGitCodeRepo,
		GitHubRepo:     DefaultGitHubRepo,
		SourceOrder:    updater.OrderAuto,
		Language:       "auto",
		UserAgent:      "bar3-service-tool-updater",
		AssetKeyword:   "windows",
		MinExeBytes:    2 << 20,
		RelaunchFn:     relaunchFn,
	})
}

// CheckSilent runs an offline-safe background check (returns state="offline" instead of error when unreachable).
func CheckSilent(ctx context.Context, svc *updater.Service) updater.Status {
	if svc == nil || !svc.GetStatus().RepoConfigured {
		if svc != nil {
			return svc.GetStatus()
		}
		return updater.Status{CurrentVersion: AppVersion, State: "idle"}
	}
	return svc.CheckForUpdateSilent(ctx)
}
