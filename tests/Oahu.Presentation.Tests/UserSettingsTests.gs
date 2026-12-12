package Oahu.Presentation.Tests

import Oahu.Core
import Oahu.Presentation
import Xunit

/// The desktop app's settings root (moved here from the Avalonia app; this
/// test used to live in Oahu.Cli.Tests, which compiled the app's file in).
class UserSettingsTests {
    @Fact
    func UserSettings_Init_Repairs_Null_Sections_And_Can_Be_Repeated() {
        let settings = UserSettings{DownloadSettings: nil, ExportSettings: nil}
        settings.Init()
        Assert.NotNull(settings.DownloadSettings)
        Assert.NotNull(settings.ExportSettings)
        Assert.Equal(SettingsDefaults.DefaultDownloadDirectory, settings.DownloadSettings!!.DownloadDirectory)
        let download = settings.DownloadSettings
        let export = settings.ExportSettings
        settings.Init()
        Assert.Same(download, settings.DownloadSettings)
        Assert.Same(export, settings.ExportSettings)
    }
}
