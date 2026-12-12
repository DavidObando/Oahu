package Oahu.Presentation

import CommunityToolkit.Mvvm.ComponentModel
import Oahu.Core
import System
import System.Threading.Tasks

/// Download, export and configuration settings. Every change is written
/// straight to the settings objects, which save themselves.
class SettingsViewModel : ObservableObject {
    private let downloadSettings DownloadSettings
    private let exportSettings ExportSettings
    private let configSettings ConfigSettings

    init(downloadSettings DownloadSettings, exportSettings ExportSettings, configSettings ConfigSettings) {
        this.downloadSettings = downloadSettings
        this.exportSettings = exportSettings
        this.configSettings = configSettings
    }

    /// Folder picker supplied by the window; nil when headless.
    var Prompts IUserPrompts? = nil

    prop AutoUpdateLibrary bool {
        get -> downloadSettings.AutoUpdateLibrary
        set {
            if downloadSettings.AutoUpdateLibrary != value {
                downloadSettings.AutoUpdateLibrary = value
                OnPropertyChanged("AutoUpdateLibrary")
                downloadSettings.OnChange()
            }
        }
    }

    prop MultiPartDownload bool {
        get -> downloadSettings.MultiPartDownload
        set {
            if downloadSettings.MultiPartDownload != value {
                downloadSettings.MultiPartDownload = value
                OnPropertyChanged("MultiPartDownload")
                downloadSettings.OnChange()
            }
        }
    }

    prop KeepEncryptedFiles bool {
        get -> downloadSettings.KeepEncryptedFiles
        set {
            if downloadSettings.KeepEncryptedFiles != value {
                downloadSettings.KeepEncryptedFiles = value
                OnPropertyChanged("KeepEncryptedFiles")
                downloadSettings.OnChange()
            }
        }
    }

    prop DownloadDirectory string {
        get -> downloadSettings.DownloadDirectory ?? ""
        set {
            if downloadSettings.DownloadDirectory != value {
                downloadSettings.DownloadDirectory = value
                OnPropertyChanged("DownloadDirectory")
                downloadSettings.OnChange()
            }
        }
    }

    prop ExportToAax bool {
        get -> exportSettings.ExportToAax ?? false
        set {
            if (exportSettings.ExportToAax ?? false) != value {
                exportSettings.ExportToAax = value
                OnPropertyChanged("ExportToAax")
                exportSettings.OnChange()
            }
        }
    }

    prop ExportDirectory string {
        get -> exportSettings.ExportDirectory ?? ""
        set {
            if exportSettings.ExportDirectory != value {
                exportSettings.ExportDirectory = value
                OnPropertyChanged("ExportDirectory")
                exportSettings.OnChange()
            }
        }
    }

    prop EncryptConfiguration bool {
        get -> configSettings.EncryptConfiguration
        set {
            if configSettings.EncryptConfiguration != value {
                configSettings.EncryptConfiguration = value
                OnPropertyChanged("EncryptConfiguration")
                configSettings.OnChange()
            }
        }
    }

    async func BrowseDownloadDirectoryAsync() {
        guard let prompts = Prompts else {
            return
        }
        let path = await prompts.PickFolderAsync("Select Download Folder", DownloadDirectory)
        if let p = path {
            if !string.IsNullOrWhiteSpace(p) {
                DownloadDirectory = p
            }
        }
    }

    async func BrowseExportDirectoryAsync() {
        guard let prompts = Prompts else {
            return
        }
        let path = await prompts.PickFolderAsync("Select Export Folder", ExportDirectory)
        if let p = path {
            if !string.IsNullOrWhiteSpace(p) {
                ExportDirectory = p
            }
        }
    }
}
