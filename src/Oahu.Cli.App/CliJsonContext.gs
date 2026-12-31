package Oahu.Cli.App

import Oahu.Aux
import Oahu.Cli.App.Core
import Oahu.Cli.App.Jobs
import Oahu.Cli.App.Models
import System.Collections.Generic
import System.Text.Json
import System.Text.Json.Serialization
import System.Text.Json.Serialization.Metadata

/// Source-generated JSON metadata for the CLI's own state files (`config.json`,
/// `queue.json`, `jobs.json`, `history.jsonl`, the DPAPI credential map).
/// These files have always written enums as numbers, so no enum converter here.
@JsonSerializable(typeof(OahuConfig))
@JsonSerializable(typeof(JobRecord))
@JsonSerializable(typeof(CliJsonGenericRoots))
partial class CliJsonContext : JsonSerializerContext { }

/// `usersettings.json` is shared with the desktop app, which writes enums as strings.
@JsonSourceGenerationOptions(UseStringEnumConverter: true)
@JsonSerializable(typeof(OahuUserSettings))
partial class CliSettingsJsonContext : JsonSerializerContext {
    shared {
        /// Metadata for (cref:SettingsManager). Lazy: the generated `Default` is
        /// initialized after this partial's statics.
        prop UserSettingsInfo JsonTypeInfo[OahuUserSettings] {
            get {
                return userSettingsInfo ??= cast[JsonTypeInfo[OahuUserSettings]](
                    JsonSerialization.CreateSerializerOptions(CliSettingsJsonContext.Default).GetTypeInfo(typeof(OahuUserSettings))
                )
            }
        }

        private var userSettingsInfo JsonTypeInfo[OahuUserSettings]? = nil
    }
}

/// Never instantiated: reaches constructed generic roots for the generator (G# can't
/// yet put a constructed generic in an attribute's `typeof`).
internal class CliJsonGenericRoots {
    prop Jobs List[JobScheduler.PersistedJob]?
    prop Queue List[QueueEntry]?
    prop Credentials Dictionary[string, string]?
}
