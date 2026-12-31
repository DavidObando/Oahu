package Oahu.Core

import Oahu.Audible.Json
import Oahu.Aux.Extensions
import System.Collections.Generic
import System.Text.Json
import System.Text.Json.Serialization
import System.Text.Json.Serialization.Metadata

/// Source-generated JSON metadata for the Audible API models and the profile
/// configuration file, used with (cref:JsonExtensions.CreateOptions) settings.
@JsonSourceGenerationOptions(UseStringEnumConverter: true)
@JsonSerializable(typeof(Voucher))
@JsonSerializable(typeof(LibraryResponse))
@JsonSerializable(typeof(ProductResponse))
@JsonSerializable(typeof(SimsBySeriesResponse))
@JsonSerializable(typeof(RegistrationResponse))
@JsonSerializable(typeof(LicenseResponse))
@JsonSerializable(typeof(MetadataContainer))
@JsonSerializable(typeof(Configuration.SerializableConfig))
@JsonSerializable(typeof(JsonElement))
internal partial class CoreJsonContext : JsonSerializerContext {
    shared {
        /// Lazy: the generated `Default` is initialized after this partial's statics.
        prop Options JsonSerializerOptions {
            get {
                return options ??= JsonExtensions.CreateOptions(CoreJsonContext.Default)
            }
        }

        private var options JsonSerializerOptions? = nil

        func TypeInfo[T]() JsonTypeInfo[T] -> cast[JsonTypeInfo[T]](Options.GetTypeInfo(typeof(T)))
    }
}

/// The encrypted profile list has always used default serializer options
/// (numeric enums, default escaping), so it gets its own context.
@JsonSerializable(typeof(ProfileJsonRoots))
internal partial class ProfileJsonContext : JsonSerializerContext {
    shared {
        func ProfileList() JsonTypeInfo[List[Profile]] -> cast[JsonTypeInfo[List[Profile]]](
            ProfileJsonContext.Default.Options.GetTypeInfo(typeof(List[Profile]))
        )
    }
}

/// Never instantiated: reaches `List[Profile]` for the generator (G# can't yet put a
/// constructed generic in an attribute's `typeof`).
internal class ProfileJsonRoots {
    prop Profiles List[Profile]?
}
