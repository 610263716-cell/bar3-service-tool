package main

import (
	"fmt"
	"io/fs"
	"log"

	"bar3-service-tool/frontend"
	"bar3-service-tool/internal/update"

	"github.com/610263716-cell/gitcode-updater/updater"
	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
)

func main() {
	// 1. Pre-flight self-check for gitcode-updater v0.2.0 (must run before GUI init)
	updater.HandleVerifySelf(update.AppVersion, func() error {
		_, err := fs.Stat(frontend.Assets, "dist/index.html")
		return err
	})

	// 2. Clean up leftover *.exe.old from previous self-update
	updater.CleanupOldExecutable()

	app := NewApp()
	err := wails.Run(&options.App{
		Title:     fmt.Sprintf("BAR3 Service Tool  v%s", update.AppVersion),
		Width:     980,
		Height:    680,
		MinWidth:  880,
		MinHeight: 600,
		AssetServer: &assetserver.Options{
			Assets: frontend.Assets,
		},
		BackgroundColour: &options.RGBA{R: 243, G: 246, B: 250, A: 1},
		OnStartup:        app.startup,
		OnShutdown:       app.shutdown,
		Bind: []interface{}{
			app,
		},
	})
	if err != nil {
		log.Fatalf("Wails startup failed: %v", err)
	}
}
