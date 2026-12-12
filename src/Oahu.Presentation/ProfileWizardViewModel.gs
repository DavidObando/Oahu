package Oahu.Presentation

import CommunityToolkit.Mvvm.ComponentModel
import Oahu.Aux
import Oahu.Aux.Extensions
import Oahu.Aux.Logging
import Oahu.CommonTypes
import Oahu.Core
import System
import System.Collections.Generic
import System.IO
import System.Linq
import System.Threading
import System.Threading.Tasks

/// The first-run setup wizard: marketplace, sign-in (direct or through the
/// browser, with CAPTCHA/MFA/CVF/approval challenges), account alias,
/// download folder, export settings, summary.
class ProfileWizardViewModel : ObservableObject {
    const StepMarketplace int32 = 0
    const StepSignIn int32 = 1
    const StepAlias int32 = 2
    const StepDownload int32 = 3
    const StepExport int32 = 4
    const StepDone int32 = 5

    private let backend IOahuBackend
    private let ui UiThread
    private let shell IShellLauncher
    private var downloadSettings DownloadSettings? = nil
    private var exportSettings ExportSettings? = nil
    private let completion TaskCompletionSource[bool] = TaskCompletionSource[bool](TaskCreationOptions.RunContinuationsAsynchronously)
    private var challengeTcs TaskCompletionSource[string]? = nil

    init(backend IOahuBackend, ui UiThread, shell IShellLauncher) {
        this.backend = backend
        this.ui = ui
        this.shell = shell
        AvailableRegions = Enum.GetValues[ERegion]().ToList().AsReadOnly()
        UpdateStepState()
        OnSelectedRegionChanged()
    }

    /// Clipboard and folder pickers supplied by the window; nil when headless.
    var Prompts IUserPrompts? = nil

    prop AvailableRegions IReadOnlyList[ERegion] {
        get;
        init;
    }

    /// Completes with true when a profile was registered, false when skipped or closed.
    prop Completion Task[bool] -> completion.Task

    /// The profile registered by the wizard, if any.
    private var profileKey IProfileKeyEx? = nil
    prop ProfileKey IProfileKeyEx? -> profileKey

    func SetSettings(download DownloadSettings?, export ExportSettings?) {
        downloadSettings = download
        exportSettings = export
        let musicDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Music", "Oahu")
        DownloadDirectory = download?.DownloadDirectory ?? Path.Combine(musicDir, "Downloads")
        ExportToAax = export?.ExportToAax ?? false
        ExportDirectory = export?.ExportDirectory ?? Path.Combine(musicDir, "Exports")
    }

    // ---- step state ----------------------------------------------------------------

    private var currentStep int32 = 0
    prop CurrentStep int32 -> currentStep
    prop TotalSteps int32 -> 6

    private var stepTitle string = ""
    prop StepTitle string -> stepTitle

    private var canGoNext bool = false
    prop CanGoNext bool -> canGoNext

    private var canGoBack bool = false
    prop CanGoBack bool -> canGoBack

    private var isComplete bool = false
    prop IsComplete bool -> isComplete

    private func SetStep(step int32) {
        currentStep = step
        OnPropertyChanged("CurrentStep")
        UpdateStepState()
    }

    private func UpdateStepState() {
        isComplete = currentStep >= StepDone
        canGoBack = currentStep > 0 && currentStep < StepDone
        canGoNext = switch currentStep {
            case StepMarketplace: true
            case StepSignIn: false
            case StepAlias: registrationSucceeded
            case StepDownload: true
            case StepExport: true
            default: false
        }
        stepTitle = switch currentStep {
            case StepMarketplace: "Select Marketplace"
            case StepSignIn: "Sign In to Audible"
            case StepAlias: "Account Alias"
            case StepDownload: "Download Folder"
            case StepExport: "Export Settings"
            case StepDone: "Setup Complete"
            default: string.Empty
        }
        OnPropertyChanged("IsComplete")
        OnPropertyChanged("CanGoBack")
        OnPropertyChanged("CanGoNext")
        OnPropertyChanged("StepTitle")
    }

    // ---- step 0: marketplace -------------------------------------------------------

    private var selectedRegion ERegion = ERegion.Us
    prop SelectedRegion ERegion {
        get { return selectedRegion }
        set {
            if SetProperty(ref selectedRegion, value, "SelectedRegion") {
                OnSelectedRegionChanged()
            }
        }
    }

    private var preAmazonAllowed bool = false
    prop PreAmazonAllowed bool -> preAmazonAllowed

    private var usePreAmazonAccount bool = false
    prop UsePreAmazonAccount bool {
        get { return usePreAmazonAccount }
        set { SetProperty(ref usePreAmazonAccount, value && preAmazonAllowed, "UsePreAmazonAccount") }
    }

    private func OnSelectedRegionChanged() {
        preAmazonAllowed = selectedRegion == ERegion.De || selectedRegion == ERegion.Uk || selectedRegion == ERegion.Us
        OnPropertyChanged("PreAmazonAllowed")
        if !preAmazonAllowed {
            UsePreAmazonAccount = false
        }
    }

    // ---- step 1: sign in -----------------------------------------------------------

    private var useDirectLogin bool = true
    prop UseDirectLogin bool {
        get { return useDirectLogin }
        set { SetProperty(ref useDirectLogin, value, "UseDirectLogin") }
    }

    private var loginUrl string = ""
    prop LoginUrl string -> loginUrl

    private var loginUrlCopied bool = false
    prop LoginUrlCopied bool -> loginUrlCopied

    private var isLoggingIn bool = false
    /// The browser sign-in has started: show the "paste the final URL" field.
    prop IsLoggingIn bool -> isLoggingIn

    private var pastedResponseUrl string = ""
    prop PastedResponseUrl string {
        get { return pastedResponseUrl }
        set { SetProperty(ref pastedResponseUrl, value ?? "", "PastedResponseUrl") }
    }

    private var emailInput string = ""
    prop EmailInput string {
        get { return emailInput }
        set { SetProperty(ref emailInput, value ?? "", "EmailInput") }
    }

    private var passwordInput string = ""
    prop PasswordInput string {
        get { return passwordInput }
        set { SetProperty(ref passwordInput, value ?? "", "PasswordInput") }
    }

    private var isProcessingResponse bool = false
    prop IsProcessingResponse bool -> isProcessingResponse

    private var loginErrorMessage string = ""
    prop LoginErrorMessage string -> loginErrorMessage

    private func SetProcessing(value bool) {
        isProcessingResponse = value
        OnPropertyChanged("IsProcessingResponse")
    }

    private func SetLoginError(text string) {
        loginErrorMessage = text
        OnPropertyChanged("LoginErrorMessage")
    }

    private func SetLoginUrlState(copied bool, loggingIn bool) {
        loginUrlCopied = copied
        isLoggingIn = loggingIn
        OnPropertyChanged("LoginUrlCopied")
        OnPropertyChanged("IsLoggingIn")
    }

    private func BuildLoginUrl() {
        try {
            loginUrl = backend.BuildLoginUri(selectedRegion, usePreAmazonAccount).ToString()
            OnPropertyChanged("LoginUrl")
            SetLoginUrlState(false, false)
            PastedResponseUrl = ""
            SetLoginError("")
        } catch (ex Exception) {
            SetLoginError(ex.Message)
        }
    }

    func OpenLoginInBrowser() {
        if !loginUrl.IsNullOrWhiteSpace() {
            shell.OpenUrl(loginUrl)
            SetLoginUrlState(true, true)
        }
    }

    func CopyLoginUrl() {
        if !loginUrl.IsNullOrWhiteSpace() {
            Prompts?.CopyText(loginUrl)
            SetLoginUrlState(true, true)
        }
    }

    async func SubmitResponseUrlAsync() {
        if pastedResponseUrl.IsNullOrWhiteSpace() {
            return
        }
        var uri Uri? = nil
        if !Uri.TryCreate(pastedResponseUrl.Trim(), UriKind.Absolute, out uri) || uri == nil {
            SetLoginError("Invalid URL. Please paste the full URL from your browser's address bar.")
            return
        }
        SetLoginError("")
        SetProcessing(true)
        try {
            let result = await backend.ParseExternalLoginResponseAsync(uri, MakeCallbacks(false))
            HandleRegisterResult(result, "Authorization failed. The sign-in URL may have expired. Please go back and try again.")
        } catch (ex Exception) {
            Log(1, this, () -> "error: ${ex.Message}")
            SetLoginError("An error occurred: ${ex.Message}")
        }
        SetProcessing(false)
    }

    async func SubmitDirectLoginAsync() {
        if emailInput.IsNullOrWhiteSpace() || passwordInput.IsNullOrWhiteSpace() {
            SetLoginError("Please enter both email and password.")
            return
        }
        SetLoginError("")
        SetProcessing(true)
        SetShowChallenge(false)
        try {
            let result = await backend.ProgrammaticLoginAsync(selectedRegion, usePreAmazonAccount, Credentials(emailInput, passwordInput), MakeCallbacks(true))
            HandleRegisterResult(result, "Authorization failed. Please check your credentials and try again.")
        } catch (OperationCanceledException) {
            SetLoginError("Sign-in was cancelled.")
        } catch (ex TimeoutException) {
            SetLoginError("Connection timed out: ${ex.Message}")
        } catch (ex Exception) {
            Log(1, this, () -> "error: ${ex.Message}")
            SetLoginError("An error occurred: ${ex.Message}")
        }
        SetProcessing(false)
        SetShowChallenge(false)
    }

    private func MakeCallbacks(withChallenges bool) Callbacks {
        if !withChallenges {
            return Callbacks{
                DeregisterDeviceConfirmCallback: (key IProfileKeyEx) -> false,
                GetAccountAliasFunc: GetAccountAliasFromWizard
            }
        }
        return Callbacks{
            DeregisterDeviceConfirmCallback: (key IProfileKeyEx) -> false,
            GetAccountAliasFunc: GetAccountAliasFromWizard,
            CaptchaCallback: HandleCaptcha,
            MfaCallback: HandleMfa,
            CvfCallback: HandleCvf,
            ApprovalCallback: HandleApproval
        }
    }

    private func HandleRegisterResult(result RegisterResult, authFailedText string) {
        Log(3, this, () -> "result=${result.Result}")
        switch result.Result {
            case EAuthorizeResult.Succ, EAuthorizeResult.DeregistrationFailed {
                profileKey = result.NewProfileKey
                OnPropertyChanged("ProfileKey")
                CustomerName = profileKey?.AccountName ?? string.Empty
                AccountAlias = profileKey?.AccountName ?? string.Empty
                registrationSucceeded = true
                OnPropertyChanged("RegistrationSucceeded")
                SetStep(StepAlias)
                if result.Result == EAuthorizeResult.DeregistrationFailed {
                    SetLoginError("Note: A previous device \"${result.PrevDeviceName}\" could not be deregistered.")
                }
            }
            case EAuthorizeResult.AuthorizationFailed {
                SetLoginError(authFailedText)
            }
            case EAuthorizeResult.RegistrationFailed {
                SetLoginError("Device registration failed. Please try again.")
            }
            default {
                SetLoginError("An error occurred: ${result.Result}")
            }
        }
    }

    // ---- challenges (raised on a worker thread; the worker blocks for the answer) ---

    private var showChallenge bool = false
    prop ShowChallenge bool -> showChallenge

    private func SetShowChallenge(value bool) {
        showChallenge = value
        OnPropertyChanged("ShowChallenge")
    }

    private var challengeMessage string = ""
    prop ChallengeMessage string -> challengeMessage

    private var challengeImage ([]uint8)? = nil
    /// Encoded CAPTCHA image, when the challenge has one.
    prop ChallengeImage ([]uint8)? -> challengeImage

    prop ChallengeHasImage bool -> challengeImage != nil

    private var challengeHasInput bool = false
    prop ChallengeHasInput bool -> challengeHasInput

    private var challengeInput string = ""
    prop ChallengeInput string {
        get { return challengeInput }
        set { SetProperty(ref challengeInput, value ?? "", "ChallengeInput") }
    }

    private var challengeInputWatermark string = ""
    prop ChallengeInputWatermark string -> challengeInputWatermark

    private var challengeSubmitText string = "Submit"
    prop ChallengeSubmitText string -> challengeSubmitText

    private func AskChallenge(image ([]uint8)?, message string, hasInput bool, watermark string, submitText string) string {
        let tcs = TaskCompletionSource[string](TaskCreationOptions.RunContinuationsAsynchronously)
        challengeTcs = tcs
        ui.Run(() -> {
            challengeImage = image
            challengeMessage = message
            challengeHasInput = hasInput
            challengeInputWatermark = watermark
            challengeSubmitText = submitText
            ChallengeInput = ""
            OnPropertyChanged("ChallengeImage")
            OnPropertyChanged("ChallengeHasImage")
            OnPropertyChanged("ChallengeMessage")
            OnPropertyChanged("ChallengeHasInput")
            OnPropertyChanged("ChallengeInputWatermark")
            OnPropertyChanged("ChallengeSubmitText")
            SetShowChallenge(true)
        })
        return tcs.Task.GetAwaiter().GetResult()
    }

    private func HandleCaptcha(imageData []uint8) string -> AskChallenge(imageData, "Please enter the text shown in the image:", true, "Enter CAPTCHA text", "Submit")

    private func HandleMfa() string -> AskChallenge(nil, "Enter the one-time password (OTP) sent to your device:", true, "Enter code", "Submit")

    private func HandleCvf() string -> AskChallenge(nil, "A verification code was sent to your registered email or phone. Enter it below:", true, "Enter verification code", "Submit")

    private func HandleApproval() {
        let _ = AskChallenge(nil, "Please approve the sign-in request on your device or email, then click Continue.", false, "", "Continue")
    }

    /// Show a challenge without a sign-in behind it, for UI previews and
    /// snapshots. Submitting or cancelling it only closes it.
    func PreviewChallenge(image ([]uint8)?, message string, hasInput bool, watermark string, submitText string) {
        challengeTcs = nil
        challengeImage = image
        challengeMessage = message
        challengeHasInput = hasInput
        challengeInputWatermark = watermark
        challengeSubmitText = submitText
        ChallengeInput = ""
        OnPropertyChanged("ChallengeImage")
        OnPropertyChanged("ChallengeHasImage")
        OnPropertyChanged("ChallengeMessage")
        OnPropertyChanged("ChallengeHasInput")
        OnPropertyChanged("ChallengeInputWatermark")
        OnPropertyChanged("ChallengeSubmitText")
        SetShowChallenge(true)
    }

    func SubmitChallenge() {
        challengeTcs?.TrySetResult(challengeInput)
        SetShowChallenge(false)
    }

    func CancelChallenge() {
        challengeTcs?.TrySetCanceled()
        SetShowChallenge(false)
    }

    // ---- step 2: alias ---------------------------------------------------------------

    private var registrationSucceeded bool = false
    prop RegistrationSucceeded bool -> registrationSucceeded

    private var customerName string = ""
    prop CustomerName string {
        get { return customerName }
        set { SetProperty(ref customerName, value ?? "", "CustomerName") }
    }

    private var accountAlias string = ""
    prop AccountAlias string {
        get { return accountAlias }
        set { SetProperty(ref accountAlias, value ?? "", "AccountAlias") }
    }

    private func GetAccountAliasFromWizard(ctxt AccountAliasContext) bool {
        if ctxt.Alias.IsNullOrWhiteSpace() {
            ctxt.Alias = ctxt.CustomerName ?? string.Empty
        }
        let customer = ctxt.CustomerName ?? string.Empty
        let alias = ctxt.Alias ?? string.Empty
        ui.Run(() -> {
            CustomerName = customer
            AccountAlias = alias
        })
        return true
    }

    // ---- steps 3 and 4: folders ---------------------------------------------------

    private var downloadDirectory string = ""
    prop DownloadDirectory string {
        get { return downloadDirectory }
        set { SetProperty(ref downloadDirectory, value ?? "", "DownloadDirectory") }
    }

    private var exportToAax bool = false
    prop ExportToAax bool {
        get { return exportToAax }
        set { SetProperty(ref exportToAax, value, "ExportToAax") }
    }

    private var exportDirectory string = ""
    prop ExportDirectory string {
        get { return exportDirectory }
        set { SetProperty(ref exportDirectory, value ?? "", "ExportDirectory") }
    }

    async func BrowseDownloadDirectoryAsync() {
        guard let prompts = Prompts else {
            return
        }
        if let path = await prompts.PickFolderAsync("Select Download Folder", downloadDirectory) {
            if !path.IsNullOrWhiteSpace() {
                DownloadDirectory = path
            }
        }
    }

    async func BrowseExportDirectoryAsync() {
        guard let prompts = Prompts else {
            return
        }
        if let path = await prompts.PickFolderAsync("Select Export Folder", exportDirectory) {
            if !path.IsNullOrWhiteSpace() {
                ExportDirectory = path
            }
        }
    }

    // ---- step 5: summary ------------------------------------------------------------

    private var completionMessage string = ""
    prop CompletionMessage string -> completionMessage

    // ---- navigation ----------------------------------------------------------------

    func Next() {
        if currentStep >= StepDone || !canGoNext {
            return
        }
        ApplyCurrentStepSettings()
        SetStep(currentStep + 1)
        if currentStep == StepSignIn {
            BuildLoginUrl()
        }
        if currentStep == StepDone {
            ApplyAllSettings()
        }
    }

    func Back() {
        if canGoBack {
            SetStep(currentStep - 1)
        }
    }

    /// Skip the rest: keep what was entered and close.
    func Skip() {
        ApplyAllSettings()
        Finish()
    }

    /// Close after the summary (or skip).
    func Finish() {
        if currentStep < StepDone {
            ApplyAllSettings()
        }
        isComplete = true
        OnPropertyChanged("IsComplete")
        challengeTcs?.TrySetCanceled()
        let _ = completion.TrySetResult(registrationSucceeded)
    }

    /// Close without applying anything (the window's close button / Escape).
    func Cancel() {
        challengeTcs?.TrySetCanceled()
        let _ = completion.TrySetResult(registrationSucceeded)
    }

    private func ApplyCurrentStepSettings() {
        switch currentStep {
            case StepAlias {
                ApplyAlias()
            }
            case StepDownload {
                ApplyDownloadFolder()
            }
            case StepExport {
                ApplyExport()
            }
            default {
            }
        }
    }

    private func ApplyAlias() {
        if let key = profileKey {
            if !accountAlias.IsNullOrWhiteSpace() {
                backend.SetAccountAlias(key, accountAlias)
            }
        }
    }

    private func ApplyDownloadFolder() {
        if let s = downloadSettings {
            if !downloadDirectory.IsNullOrWhiteSpace() {
                s.DownloadDirectory = downloadDirectory
            }
        }
    }

    private func ApplyExport() {
        if let s = exportSettings {
            s.ExportToAax = exportToAax
            if exportToAax && !exportDirectory.IsNullOrWhiteSpace() {
                s.ExportDirectory = exportDirectory
            }
        }
    }

    private func ApplyAllSettings() {
        ApplyAlias()
        ApplyDownloadFolder()
        ApplyExport()
        if let key = profileKey {
            let lines = List[string]()
            lines.Add("Setup complete!")
            lines.Add("")
            lines.Add("Region: ${key.Region}")
            lines.Add("Account: " + (if accountAlias.IsNullOrWhiteSpace() { key.AccountName ?? "" } else { accountAlias }))
            lines.Add("Device: ${key.DeviceName}")
            if !downloadDirectory.IsNullOrWhiteSpace() {
                lines.Add("Download folder: " + downloadDirectory)
            }
            if exportToAax {
                lines.Add("Export folder: " + exportDirectory)
            }
            completionMessage = string.Join("\n", lines)
        } else {
            completionMessage = "Setup skipped. You can configure settings later."
        }
        OnPropertyChanged("CompletionMessage")
    }
}
