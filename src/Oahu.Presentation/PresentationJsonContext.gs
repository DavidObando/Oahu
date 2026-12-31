package Oahu.Presentation

import Oahu.Aux
import System.Text.Json
import System.Text.Json.Serialization
import System.Text.Json.Serialization.Metadata

/// Source-generated JSON metadata for the desktop app's settings files.
@JsonSourceGenerationOptions(UseStringEnumConverter: true)
@JsonSerializable(typeof(UserSettings))
@JsonSerializable(typeof(UiPreferences))
partial class PresentationJsonContext : JsonSerializerContext {
    shared {
        /// `usersettings.json` metadata for (cref:SettingsManager). Lazy: the generated
        /// `Default` is initialized after this partial's statics.
        prop UserSettingsInfo JsonTypeInfo[UserSettings] {
            get {
                return userSettingsInfo ??= cast[JsonTypeInfo[UserSettings]](
                    JsonSerialization.CreateSerializerOptions(PresentationJsonContext.Default).GetTypeInfo(typeof(UserSettings))
                )
            }
        }

        private var userSettingsInfo JsonTypeInfo[UserSettings]? = nil
    }
}
