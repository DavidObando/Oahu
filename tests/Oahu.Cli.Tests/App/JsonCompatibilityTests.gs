package Oahu.Cli.Tests.App

import Oahu.Audible.Json
import Oahu.Aux
import Oahu.Cli.App
import Oahu.Cli.App.Core
import Oahu.Cli.App.Jobs
import Oahu.Cli.App.Models
import Oahu.Cli.Server
import Oahu.Core
import Oahu.Presentation
import System
import System.Collections
import System.Collections.Generic
import System.Linq
import System.Reflection
import System.Text.Encodings.Web
import System.Text.Json
import System.Text.Json.Serialization
import System.Text.Json.Serialization.Metadata
import Xunit

/// Native AOT replaced reflection-based JSON with source-generated metadata. Every
/// persisted or wire type is filled with sample values, then written with the options
/// used before the switch (reflection) and with the new metadata: the bytes must match,
/// and reading the new output back must lose nothing.
class JsonCompatibilityTests {
    @Fact
    func AudibleModels_Match_Reflection_Output() {
        for type in []Type{
            typeof(Voucher),
            typeof(LibraryResponse),
            typeof(ProductResponse),
            typeof(SimsBySeriesResponse),
            typeof(RegistrationResponse),
            typeof(LicenseResponse),
            typeof(MetadataContainer)
        } {
            AssertCompatible(type, LegacyExtensionsOptions(), CoreJsonContext.Options.GetTypeInfo(type))
        }
    }

    @Fact
    func ProfileConfiguration_Matches_Reflection_Output() {
        let type = typeof(Configuration.SerializableConfig)
        AssertCompatible(type, LegacyExtensionsOptions(), CoreJsonContext.Options.GetTypeInfo(type))
    }

    @Fact
    func EncryptedProfileList_Matches_Reflection_Output() {
        AssertCompatible(typeof(List[Profile]), LegacyDefaultOptions(), ProfileJsonContext.ProfileList())
    }

    @Fact
    func UserSettings_Match_Reflection_Output_In_Both_Apps() {
        AssertCompatible(typeof(OahuUserSettings), LegacySettingsOptions(), CliSettingsJsonContext.UserSettingsInfo)
        AssertCompatible(typeof(UserSettings), LegacySettingsOptions(), PresentationJsonContext.UserSettingsInfo)
    }

    @Fact
    func UserSettings_With_Null_Directories_Preserve_The_Active_Profile() {
        let json = "{\"DownloadSettings\":{\"DownloadDirectory\":null,\"Profile\":{\"AccountAlias\":\"Test Account\",\"Region\":\"Us\"}},"
            + "\"ConfigSettings\":{},\"ExportSettings\":{\"ExportToAax\":null,\"ExportDirectory\":null}}"
        let cli = cast[OahuUserSettings](JsonSerializer.Deserialize(json, CliSettingsJsonContext.UserSettingsInfo)!!)
        let desktop = cast[UserSettings](JsonSerializer.Deserialize(json, PresentationJsonContext.UserSettingsInfo)!!)
        Assert.Equal("Test Account", cli.DownloadSettings.Profile?.AccountAlias)
        Assert.Equal("Us", cli.DownloadSettings.Profile?.Region.ToString())
        Assert.Equal("Test Account", desktop.DownloadSettings?.Profile?.AccountAlias)
        Assert.Equal("Us", desktop.DownloadSettings?.Profile?.Region.ToString())
    }

    @Fact
    func UiPreferences_Match_Reflection_Output() {
        let current = JsonSerializerOptions{WriteIndented: true, TypeInfoResolver: PresentationJsonContext.Default}
        AssertCompatible(
            typeof(UiPreferences),
            JsonSerializerOptions{WriteIndented: true, TypeInfoResolver: DefaultJsonTypeInfoResolver()},
            current.GetTypeInfo(typeof(UiPreferences))
        )
    }

    @Fact
    func CliStateFiles_Match_Reflection_Output() {
        let persistedJob = typeof(JobScheduler).GetNestedType("PersistedJob", BindingFlags.NonPublic)!!
        for type in []Type{
            typeof(OahuConfig),
            typeof(JobRecord),
            typeof(List[QueueEntry]),
            typeof(List[int32]).GetGenericTypeDefinition().MakeGenericType(persistedJob)
        } {
            AssertCompatible(type, LegacyAtomicFileOptions(), AtomicFile.DefaultJsonOptions.GetTypeInfo(type))
        }
        let jsonl = JsonSerializerOptions(AtomicFile.DefaultJsonOptions){WriteIndented = false}
        let legacyJsonl = JsonSerializerOptions(LegacyAtomicFileOptions()){WriteIndented = false}
        AssertCompatible(typeof(JobRecord), legacyJsonl, jsonl.GetTypeInfo(typeof(JobRecord)))
        AssertCompatible(
            typeof(Dictionary[string, string]),
            LegacyDefaultOptions(),
            CliJsonContext.Default.Options.GetTypeInfo(typeof(Dictionary[string, string]))
        )
    }

    @Fact
    func ServerPayloads_Match_Reflection_Output() {
        let web = JsonSerializerOptions(JsonSerializerDefaults.Web){TypeInfoResolver = ServerJsonContext.Default}
        let legacyWeb = JsonSerializerOptions(JsonSerializerDefaults.Web){TypeInfoResolver = DefaultJsonTypeInfoResolver()}
        let payloads = typeof(ServerJsonContext)
            .Assembly
            .GetTypes()
            .Where((t Type) -> (t.Name.StartsWith("AnonymousType", StringComparison.Ordinal) || t.Name.EndsWith("Body", StringComparison.Ordinal)) && t.GetConstructors().Length > 0)
            .ToList()
        Assert.True(payloads.Count >= 20, "expected the server's result and body types")
        for type in payloads {
            AssertCompatible(type, legacyWeb, web.GetTypeInfo(type))
        }
        let audit = Dictionary[string, object?]{["ts"] = "now", ["latencyMs"] = 5L, ["tool"] = "doctor", ["ok"] = true}
        Assert.Equal(
            JsonSerializer.Serialize(audit, LegacyDefaultOptions()),
            ServerJsonContext.Serialize(audit)
        )
    }

    shared {
        private func LegacyDefaultOptions() JsonSerializerOptions -> JsonSerializerOptions{
            TypeInfoResolver: DefaultJsonTypeInfoResolver()
        }

        /// `JsonSerialization.SerializerOptions` before Native AOT.
        private func LegacySettingsOptions() JsonSerializerOptions -> JsonSerializerOptions{
            TypeInfoResolver: DefaultJsonTypeInfoResolver(),
            WriteIndented: true,
            ReadCommentHandling: JsonCommentHandling.Skip,
            AllowTrailingCommas: true,
            Converters: {JsonStringEnumConverter()},
            Encoder: JavaScriptEncoder.UnsafeRelaxedJsonEscaping
        }

        /// `JsonExtensions.Options` before Native AOT.
        private func LegacyExtensionsOptions() JsonSerializerOptions {
            let options = LegacySettingsOptions()
            options.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
            return options
        }

        /// `AtomicFile.DefaultJsonOptions` before Native AOT.
        private func LegacyAtomicFileOptions() JsonSerializerOptions -> JsonSerializerOptions{
            TypeInfoResolver: DefaultJsonTypeInfoResolver(),
            WriteIndented: true,
            PropertyNamingPolicy: JsonNamingPolicy.CamelCase,
            AllowTrailingCommas: true,
            ReadCommentHandling: JsonCommentHandling.Skip
        }

        private func AssertCompatible(type Type, legacy JsonSerializerOptions, current JsonTypeInfo) {
            let value = Sample(type, 0, type.Name)
            let expected = JsonSerializer.Serialize(value, type, legacy)
            Assert.Equal(expected, JsonSerializer.Serialize(value, current))
            Assert.NotEqual("{}", expected)
            let roundTripped = JsonSerializer.Deserialize(expected, current)
            Assert.Equal(expected, JsonSerializer.Serialize(roundTripped, type, legacy))
        }

        /// A deterministic, fully populated instance of [`type`](paramref).
        private func Sample(type Type, depth int32, name string) object? {
            let underlying = Nullable.GetUnderlyingType(type)
            if underlying != nil {
                return Sample(underlying, depth, name)
            }
            if type == typeof(string) {
                return "v-" + name
            }
            if type == typeof(bool) {
                return true
            }
            if type == typeof(int32) {
                return 7
            }
            if type == typeof(uint32) {
                return uint32(8)
            }
            if type == typeof(int64) {
                return 9L
            }
            if type == typeof(float64) {
                return 1.5
            }
            if type == typeof(float32) {
                return float32(2.5)
            }
            if type == typeof(decimal) {
                return 3.25m
            }
            if type == typeof(DateTime) {
                return DateTime(2024, 5, 6, 7, 8, 9, DateTimeKind.Utc)
            }
            if type == typeof(DateTimeOffset) {
                return DateTimeOffset(2024, 5, 6, 7, 8, 9, TimeSpan.FromHours(2.0))
            }
            if type == typeof(TimeSpan) {
                return TimeSpan.FromMinutes(3.0)
            }
            if type.IsEnum {
                let values = Enum.GetValuesAsUnderlyingType(type)
                return Enum.ToObject(type, values.GetValue(if values.Length > 1 { 1 } else { 0 })!!)
            }
            if type == typeof(object) {
                return "v-" + name
            }
            if type == typeof(JsonElement) {
                return JsonDocument.Parse("{\"k\":1}").RootElement
            }
            if depth > 4 {
                return nil
            }
            if type.IsArray {
                let element = type.GetElementType()!!
                let array = Array.CreateInstance(element, 1)
                array.SetValue(Sample(element, depth + 1, name), 0)
                return array
            }
            if type.IsGenericType {
                let definition = type.GetGenericTypeDefinition()
                let args = type.GetGenericArguments()
                if definition == typeof(KeyValuePair[int32, int32]).GetGenericTypeDefinition() {
                    return Activator.CreateInstance(type, Sample(args[0], depth + 1, name), Sample(args[1], depth + 1, name))
                }
                if args.Length == 1 && typeof(List[int32]).GetGenericTypeDefinition().MakeGenericType(args[0]).IsAssignableTo(type) {
                    let list = cast[IList](Activator.CreateInstance(typeof(List[int32]).GetGenericTypeDefinition().MakeGenericType(args[0]))!!)
                    list.Add(Sample(args[0], depth + 1, name))
                    return list
                }
                if args.Length == 2 && typeof(Dictionary[int32, int32]).GetGenericTypeDefinition().MakeGenericType(args).IsAssignableTo(type) {
                    let dict = cast[IDictionary](Activator.CreateInstance(typeof(Dictionary[int32, int32]).GetGenericTypeDefinition().MakeGenericType(args))!!)
                    dict.Add(Sample(args[0], depth + 1, name + "Key")!!, Sample(args[1], depth + 1, name))
                    return dict
                }
            }
            if type.IsInterface || type.IsAbstract || type.IsPrimitive {
                return nil
            }
            return Populate(type, depth + 1)
        }

        private func Populate(type Type, depth int32) object {
            let parameterless = type.GetConstructor(Type.EmptyTypes)
            let instance = if parameterless != nil {
                parameterless.Invoke(nil)
            } else {
                let ctor = type.GetConstructors().OrderByDescending((c ConstructorInfo) -> c.GetParameters().Length).First()
                ctor.Invoke(ctor.GetParameters().Select((p ParameterInfo) -> Sample(p.ParameterType, depth, p.Name!!)).ToArray())
            }
            for property in type.GetProperties(BindingFlags.Public | BindingFlags.Instance) {
                if property.SetMethod?.IsPublic == true && property.GetIndexParameters().Length == 0 {
                    property.SetValue(instance, Sample(property.PropertyType, depth, property.Name))
                }
            }
            return instance
        }
    }
}
