package Oahu.Presentation

import Oahu.Aux
import Oahu.Aux.Extensions
import Oahu.BooksDatabase
import Oahu.CommonTypes
import Oahu.Common.Util
import Oahu.Core
import System
import System.Collections.Generic
import System.Linq
import System.Threading
import System.Threading.Tasks

/// The signed-in account as the header shows it.
data class LoadedProfile(AliasKey IProfileAliasKey, DisplayName string?, GivenName string?, Subtitle string, HasApi bool) { }

/// Everything the desktop app asks of Oahu.Core. `CoreBackend` is the real
/// one; tests and snapshot mode use fakes so no account or network is touched.
interface IOahuBackend {
    /// True when at least one registered profile exists.
    func HasProfilesAsync() Task[bool];

    /// Apply pending database migrations; false when the database is unusable.
    func InitializeDatabaseAsync() Task[bool];

    /// Load the saved profile (or the first one). Nil when there is none.
    func LoadProfileAsync(saved IProfileAliasKey?) Task[LoadedProfile?];

    /// Forget the loaded profile and its API session.
    func ClearSession();

    /// Pull the library from Audible; the number of items, or nil on failure.
    func SyncLibraryAsync() Task[int32?];

    func DownloadCoverImagesAsync() Task;

    /// Reset books whose output files are gone; returns how many were reset.
    func VerifyCompletedDownloads(download DownloadSettings, export ExportSettings) int32;

    func GetBooks() IReadOnlyList[Book];

    func RemoveAllProfilesAsync() Task[bool];

    /// Download, decrypt and (when enabled) export the given conversions.
    func RunDownloadsAsync(
        conversions IReadOnlyList[Conversion],
        progress IProgress[ProgressMessage],
        onStateChanged Action[Conversion],
        ct CancellationToken
    ) Task;

    // Setup wizard

    func BuildLoginUri(region ERegion, preAmazon bool) Uri;

    func ParseExternalLoginResponseAsync(uri Uri, callbacks Callbacks) Task[RegisterResult];

    func ProgrammaticLoginAsync(region ERegion, preAmazon bool, credentials Credentials, callbacks Callbacks) Task[RegisterResult];

    func SetAccountAlias(key IProfileKey, alias string);
}

/// (cref:IOahuBackend) over a real (cref:AudibleClient).
class CoreBackend : IOahuBackend {
    private let client AudibleClient
    private let settings UserSettings
    private var api IAudibleApi? = nil

    init(client AudibleClient, settings UserSettings) {
        this.client = client
        this.settings = settings
    }

    async func HasProfilesAsync() Task[bool] {
        let profiles = await client.GetProfilesAsync()
        return !profiles.IsNullOrEmpty()
    }

    func InitializeDatabaseAsync() Task[bool] -> BookDbContextLazyLoad.StartupAsync()

    async func LoadProfileAsync(saved IProfileAliasKey?) Task[LoadedProfile?] {
        api = nil
        let key = await client.ConfigFromFileAsync(saved, AcceptAccountAlias)
        if key == nil {
            return nil
        }
        api = client.Api
        if let a = api {
            a.GetAccountAliasFunc = AcceptAccountAlias
        }
        let parts = List[string]()
        if !string.IsNullOrWhiteSpace(key.AccountAlias) {
            parts.Add(key.AccountAlias!!)
        }
        if let pk = client.ProfileKey {
            parts.Add(pk.Region.ToString())
        }
        let subtitle = if parts.Count > 0 { string.Join(" • ", parts) } else { "Audible account" }
        return LoadedProfile(key, client.CurrentCustomerName, client.CurrentGivenName, subtitle, api != nil)
    }

    func ClearSession() {
        api = nil
    }

    async func SyncLibraryAsync() Task[int32?] {
        guard let a = api else {
            return nil
        }
        let result = await a.GetLibraryAsync(false)
        if result == nil {
            return nil
        }
        return result.Items?.Length ?? 0
    }

    async func DownloadCoverImagesAsync() {
        if let a = api {
            await a.DownloadCoverImagesAsync()
        }
    }

    func VerifyCompletedDownloads(download DownloadSettings, export ExportSettings) int32 {
        guard let a = api else {
            return 0
        }
        return a.VerifyCompletedDownloads(download, export)
    }

    func GetBooks() IReadOnlyList[Book] {
        guard let a = api else {
            return List[Book]()
        }
        return (a.GetBooks() ?? Enumerable.Empty[Book]()).ToList()
    }

    func RemoveAllProfilesAsync() Task[bool] {
        api = nil
        return client.RemoveAllProfilesAsync()
    }

    async func RunDownloadsAsync(
        conversions IReadOnlyList[Conversion],
        progress IProgress[ProgressMessage],
        onStateChanged Action[Conversion],
        ct CancellationToken
    ) {
        guard let a = api else {
            throw InvalidOperationException("API not initialized.")
        }
        let download = settings.DownloadSettings!!
        let export = settings.ExportSettings
        let doExport = export?.ExportToAax ?? false
        let exporter AaxExporter? = if doExport { AaxExporter(export, download) } else { nil }
        using let job = DownloadDecryptJob[CancellationScope](a, download, (c Conversion) -> onStateChanged(c))
        var convertAction ConvertDelegate[CancellationScope]? = nil
        if let ex = exporter {
            convertAction = (book Book, ctx CancellationScope, callback(Conversion) -> void) -> {
                ex.Export(book, SimpleConversionContext(nil, ctx.CancellationToken), callback)
            }
        }
        await job.DownloadDecryptAndConvertAsync(conversions, progress, CancellationScope(ct), convertAction)
    }

    func BuildLoginUri(region ERegion, preAmazon bool) Uri -> client.ConfigBuildNewLoginUri(region, preAmazon)

    func ParseExternalLoginResponseAsync(uri Uri, callbacks Callbacks) Task[RegisterResult] -> client.ConfigParseExternalLoginResponseAsync(uri, callbacks)

    func ProgrammaticLoginAsync(region ERegion, preAmazon bool, credentials Credentials, callbacks Callbacks) Task[RegisterResult] -> client.ConfigFromProgrammaticLoginAsync(region, preAmazon, credentials, callbacks)

    func SetAccountAlias(key IProfileKey, alias string) {
        client.SetAccountAlias(key, alias)
    }

    /// Accept the customer name as the account alias when none is set.
    private func AcceptAccountAlias(ctxt AccountAliasContext) bool {
        if ctxt.Alias.IsNullOrWhiteSpace() {
            ctxt.Alias = ctxt.CustomerName ?? string.Empty
        }
        return true
    }
}

/// (cref:ICancellation) for (cref:DownloadDecryptJob{T}).
class CancellationScope : ICancellation {
    init(token CancellationToken) {
        CancellationToken = token
    }

    prop CancellationToken CancellationToken {
        get;
        init;
    }
}
