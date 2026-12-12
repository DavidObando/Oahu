package Oahu.App

import Goo
import Goo.Widgets
import Oahu.CommonTypes
import Oahu.Presentation
import System
import System.Collections.Generic
import System.Linq
import System.Threading.Tasks

/// The setup wizard: an in-window modal over a scrim, six steps.
partial class Shell {
    private var challengeImageBytes ([]uint8)? = nil
    private var challengeImage ImageSource? = nil

    private func RegionLabel(r ERegion) string {
        return switch r {
            case ERegion.De: "Germany · audible.de"
            case ERegion.Us: "United States · audible.com"
            case ERegion.Uk: "United Kingdom · audible.co.uk"
            case ERegion.Fr: "France · audible.fr"
            case ERegion.Ca: "Canada · audible.ca"
            case ERegion.It: "Italy · audible.it"
            case ERegion.Au: "Australia · audible.com.au"
            case ERegion.In: "India · audible.in"
            case ERegion.Jp: "Japan · audible.co.jp"
            case ERegion.Es: "Spain · audible.es"
            case ERegion.Br: "Brazil · audible.com.br"
            default: r.ToString()
        }
    }

    private func WizardOverlay(w ProfileWizardViewModel) Blob {
        let body = switch w.CurrentStep {
            case 0: MarketplaceStep(w)
            case 1: SignInStep(w)
            case 2: AliasStep(w)
            case 3: DownloadStep(w)
            case 4: ExportStep(w)
            default: DoneStep(w)
        }
        let footer = Row{
            Padding: Edges(12.0, 16.0),
            Gap: 8.0,
            AlignItems: AlignItems.Center,
            BackgroundColor: p.Surface2,
            BorderWidth: Edges{Top: 1.0},
            BorderColor: Edges[Color]{Top: p.Line},
        }
        if w.IsComplete {
            footer.Add(Ui.Spacer())
            footer.Add(Ui.Btn(p, "Done", () -> w.Finish(), BtnKind.Primary, false, Icons.Check))
        } else {
            footer.Add(Ui.Btn(p, "Skip setup", () -> w.Skip(), BtnKind.Ghost))
            footer.Add(Ui.Btn(p, "Close", () -> w.Cancel(), BtnKind.Ghost))
            footer.Add(Ui.Spacer())
            footer.Add(Ui.Btn(p, "Back", () -> w.Back(), BtnKind.Secondary, !w.CanGoBack, Icons.ArrowLeft))
            footer.Add(Ui.Btn(p, "Next", () -> w.Next(), BtnKind.Primary, !w.CanGoNext, Icons.ArrowRight))
        }
        let content = Column{
            Flex: 1.0,
            MinHeight: 0.0,
            StepBar(w),
            Column{
                Flex: 1.0,
                MinHeight: 0.0,
                OverflowY: Overflow.Scroll,
                Padding: 20.0,
                Gap: 14.0,
                Ui.Display(w.StepTitle, p.Ink, 22.0),
                body,
            },
            footer,
        }
        return Scrim(Column{
            Width: 640.0,
            Height: 560.0,
            Accessibility: Accessibility{Role: AccessibilityRole.Dialog, Name: "Setup: " + w.StepTitle},
            Ui.Panel(p, "Setup", "Step ${w.CurrentStep + 1} of ${w.TotalSteps}", content, nil, true, "wizard"),
        })
    }

    private func StepBar(w ProfileWizardViewModel) Blob {
        let names = []string{"Marketplace", "Sign in", "Alias", "Downloads", "Export", "Done"}
        let row = Row{
            Padding: Edges(12.0, 20.0, 0.0, 20.0),
            Gap: 4.0,
            FlexShrink: 0.0,
        }
        for i in 0 ... names.Length {
            let done = i < w.CurrentStep
            let current = i == w.CurrentStep
            let color = if current || done { p.Accent } else { p.Line }
            row.Add(Column{
                Flex: 1.0,
                Gap: 6.0,
                MinWidth: 0.0,
                Container{Height: 4.0, BackgroundColor: color},
                Ui.Caps(names[i], if current { p.Ink } else { p.Muted }, 11.0, if current { 600.0 } else { 500.0 }),
            })
        }
        return row
    }

    private func MarketplaceStep(w ProfileWizardViewModel) Blob {
        let items = w.AvailableRegions.Select((r ERegion) -> SelectionItem(r.ToString(), RegionLabel(r))).ToList()
        return Column{
            Gap: 14.0,
            Ui.Body("Choose the Audible marketplace where you bought your books.", p.Muted, 14.0),
            ComboBox{
                Key: "region",
                Label: "Marketplace",
                Items: items,
                SelectedId: w.SelectedRegion.ToString(),
                OnSelect: (id string) -> {
                    if Enum.TryParse[ERegion](id, out var region) {
                        w.SelectedRegion = region
                    }
                },
            },
            Checkbox{
                Value: w.UsePreAmazonAccount,
                Disabled: !w.PreAmazonAllowed,
                Label: "Use a pre-Amazon Audible account",
                Description: "Only for accounts created on audible.de, audible.co.uk or audible.com before the Amazon sign-in.",
                OnChange: (v bool) -> {
                    w.UsePreAmazonAccount = v
                },
            },
        }
    }

    private func SignInStep(w ProfileWizardViewModel) Blob {
        if w.ShowChallenge {
            return ChallengeView(w)
        }
        let col = Column{
            Gap: 14.0,
            Row(){
                Ui.Segmented(p, []string{"direct", "browser"}, []string{"Email and password", "Browser sign-in"}, if w.UseDirectLogin { "direct" } else { "browser" }, (id string) -> {
                    w.UseDirectLogin = id == "direct"
                }),
            },
        }
        if w.UseDirectLogin {
            col.Add(Ui.Body("Oahu signs in to Audible directly. Your password is only sent to Amazon.", p.Muted, 13.5))
            col.Add(TextField{
                Key: "email",
                Label: "Email",
                Value: w.EmailInput,
                Placeholder: "you@example.com",
                Disabled: w.IsProcessingResponse,
                OnChange: (v string) -> {
                    w.EmailInput = v
                },
            })
            col.Add(TextField{
                Key: "password",
                Label: "Password",
                Value: w.PasswordInput,
                Password: true,
                PeekPassword: true,
                Disabled: w.IsProcessingResponse,
                OnChange: (v string) -> {
                    w.PasswordInput = v
                },
                OnSubmit: (v string) -> {
                    let _ = w.SubmitDirectLoginAsync()
                },
            })
            col.Add(Row{
                Gap: 10.0,
                AlignItems: AlignItems.Center,
                Ui.Btn(p, "Sign in", Ui.Async(() -> w.SubmitDirectLoginAsync()), BtnKind.Primary, w.IsProcessingResponse, Icons.SignIn),
                if w.IsProcessingResponse { Ui.Plate(p, PlateState.Busy, "Signing in") } else { Container{} },
            })
        } else {
            col.Add(Ui.Body("1. Open the Amazon sign-in page and sign in. 2. When the browser shows a page that is not found, copy its full address and paste it below.", p.Muted, 13.5))
            col.Add(Row{
                Gap: 8.0,
                Ui.Btn(p, "Open sign-in page", () -> w.OpenLoginInBrowser(), BtnKind.Secondary, false, Icons.Link),
                Ui.Btn(p, if w.LoginUrlCopied { "Copied" } else { "Copy address" }, () -> w.CopyLoginUrl(), BtnKind.Ghost, false, if w.LoginUrlCopied { Icons.Check } else { Icons.Copy }),
            })
            col.Add(Ui.Mono(Ui.MiddleEllipsis(w.LoginUrl, 92), p.Muted, 12.0))
            col.Add(TextField{
                Key: "response",
                Label: "Address after sign-in",
                Value: w.PastedResponseUrl,
                Placeholder: "https://www.amazon.com/ap/maplanding?...",
                Disabled: w.IsProcessingResponse,
                OnChange: (v string) -> {
                    w.PastedResponseUrl = v
                },
            })
            col.Add(Row{
                Gap: 10.0,
                AlignItems: AlignItems.Center,
                Ui.Btn(p, "Submit", Ui.Async(() -> w.SubmitResponseUrlAsync()), BtnKind.Primary, w.IsProcessingResponse || w.PastedResponseUrl.Trim().Length == 0, Icons.Check),
                if w.IsProcessingResponse { Ui.Plate(p, PlateState.Busy, "Checking") } else { Container{} },
            })
        }
        if w.LoginErrorMessage.Length > 0 {
            col.Add(Row{
                Gap: 10.0,
                AlignItems: AlignItems.Start,
                Ui.Plate(p, PlateState.Alert, "Alert"),
                Ui.Body(w.LoginErrorMessage, p.Ink, 13.5),
            })
        }
        return col
    }

    private func ChallengeView(w ProfileWizardViewModel) Blob {
        let col = Column{
            Gap: 14.0,
            Row{Gap: 10.0, AlignItems: AlignItems.Center, Ui.Plate(p, PlateState.Info, "Verify"), Ui.Body(w.ChallengeMessage, p.Ink, 14.0)},
        }
        if let bytes = w.ChallengeImage {
            if !Object.ReferenceEquals(bytes, challengeImageBytes) {
                challengeImageBytes = bytes
                challengeImage = nil
                try {
                    challengeImage = ImageSource.Decode(ReadOnlyMemory[uint8](bytes))
                } catch (Exception) {
                    challengeImage = nil
                }
            }
            if let img = challengeImage {
                col.Add(Container{
                    Padding: 8.0,
                    BackgroundColor: Color.White,
                    AlignSelf: AlignSelf.Start,
                    Image{Source: img, Height: 70.0, Fit: ContentFit.Contain, AccessibilityName: "CAPTCHA image"},
                })
            } else {
                col.Add(Ui.Body("The CAPTCHA image could not be shown.", p.AlertText, 13.0))
            }
        }
        if w.ChallengeHasInput {
            col.Add(TextField{
                Key: "challenge",
                Value: w.ChallengeInput,
                Placeholder: w.ChallengeInputWatermark,
                AccessibilityName: w.ChallengeInputWatermark,
                OnChange: (v string) -> {
                    w.ChallengeInput = v
                },
                OnSubmit: (v string) -> w.SubmitChallenge(),
            })
        }
        col.Add(Row{
            Gap: 8.0,
            Ui.Btn(p, w.ChallengeSubmitText, () -> w.SubmitChallenge(), BtnKind.Primary, false, Icons.Check),
            Ui.Btn(p, "Cancel", () -> w.CancelChallenge(), BtnKind.Ghost),
        })
        return col
    }

    private func AliasStep(w ProfileWizardViewModel) Blob {
        return Column{
            Gap: 14.0,
            Row{Gap: 10.0, AlignItems: AlignItems.Center, Ui.Plate(p, PlateState.Nominal, "Signed in"), Ui.Body("Oahu is registered as a device on this account.", p.Ink, 14.0)},
            Ui.Readout(p, "Account", w.CustomerName, false),
            TextField{
                Key: "alias",
                Label: "Account alias",
                Description: "A short name for this account, shown in Oahu.",
                Value: w.AccountAlias,
                OnChange: (v string) -> {
                    w.AccountAlias = v
                },
            },
            if w.LoginErrorMessage.Length > 0 { Container(){Ui.Body(w.LoginErrorMessage, p.WarnText, 13.0)} } else { Container{} },
        }
    }

    private func DownloadStep(w ProfileWizardViewModel) Blob {
        return Column{
            Gap: 14.0,
            Ui.Body("Where should Oahu save your audiobooks?", p.Muted, 14.0),
            FolderField("Download folder", w.DownloadDirectory, "Choose a folder", (v string) -> {
                w.DownloadDirectory = v
            }, () -> w.BrowseDownloadDirectoryAsync()),
        }
    }

    private func ExportStep(w ProfileWizardViewModel) Blob {
        return Column{
            Gap: 14.0,
            Checkbox{
                Value: w.ExportToAax,
                Label: "Export to AAX",
                Description: "Also write an .aax copy for players that need one.",
                OnChange: (v bool) -> {
                    w.ExportToAax = v
                },
            },
            FolderField("Export folder", w.ExportDirectory, "Choose a folder", (v string) -> {
                w.ExportDirectory = v
            }, () -> w.BrowseExportDirectoryAsync(), !w.ExportToAax),
        }
    }

    private func DoneStep(w ProfileWizardViewModel) Blob {
        return Column{
            Gap: 14.0,
            Row{
                Gap: 10.0,
                AlignItems: AlignItems.Center,
                if w.RegistrationSucceeded { Ui.Plate(p, PlateState.Nominal, "Ready") } else { Ui.Plate(p, PlateState.Standby, "Skipped") },
            },
            Text{Content: w.CompletionMessage, FontFamily: Fonts.Mono, FontSize: 13.0, LineHeight: 1.5, Color: p.Ink, MinWidth: 0.0},
        }
    }
}
