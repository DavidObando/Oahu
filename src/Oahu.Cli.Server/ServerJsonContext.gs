package Oahu.Cli.Server

import Oahu.Cli.Server.Hosting
import Oahu.Cli.Server.Tools
import System
import System.Collections.Generic
import System.Text.Json
import System.Text.Json.Serialization
import System.Text.Json.Serialization.Metadata

/// Source-generated JSON metadata for every type the server serializes: REST
/// bodies, tool results (including the runtime types behind `object`-typed
/// members), SSE payloads, and audit entries. Native AOT has no reflection-based
/// serializer, so anything returned as `object` must be listed here.
@JsonSerializable(typeof(HttpEndpoints.QueueAddBody))
@JsonSerializable(typeof(HttpEndpoints.DownloadBody))
@JsonSerializable(typeof(HttpEndpoints.ConfigSetBody))
@JsonSerializable(typeof(AnonymousType6_D25B56FA8EAF4772))
@JsonSerializable(typeof(AnonymousType5_637EA6E856209F0A))
@JsonSerializable(typeof(AnonymousType2_E5A9FB6D59E3C77C))
@JsonSerializable(typeof(AnonymousType2_956813145F43AA74))
@JsonSerializable(typeof(AnonymousType1_17CFA0C5C5D43F37))
@JsonSerializable(typeof(AnonymousType2_550C07EABA52BBC1))
@JsonSerializable(typeof(AnonymousType2_8A7DDA38274957D0))
@JsonSerializable(typeof(AnonymousType1_D432BCBCA3059D90))
@JsonSerializable(typeof(AnonymousType3_3071DF11A08A131F))
@JsonSerializable(typeof(AnonymousType1_5AB257F99205C311))
@JsonSerializable(typeof(AnonymousType1_C37359C934E9B7ED))
@JsonSerializable(typeof(AnonymousType2_26140CE6B2D70CEF))
@JsonSerializable(typeof(AnonymousType1_1C77DBAF0B13F989))
@JsonSerializable(typeof(AnonymousType5_60D22B8337229951))
@JsonSerializable(typeof(AnonymousType3_106C959C89CE327E))
@JsonSerializable(typeof(AnonymousType2_79C45CAF27E90B9C))
@JsonSerializable(typeof(AnonymousType2_AA484FA13E46DAA8))
@JsonSerializable(typeof(AnonymousType7_89FF380C8D19EED5))
@JsonSerializable(typeof(AnonymousType10_B9BA54098F65E899))
@JsonSerializable(typeof(AnonymousType5_EA23B2AE57F30DA3))
@JsonSerializable(typeof(AnonymousType10_53F172C3483AC3F7))
@JsonSerializable(typeof(AnonymousType9_87954055FB027B33))
@JsonSerializable(typeof(ServerJsonGenericRoots))
@JsonSerializable(typeof(object))
@JsonSerializable(typeof(string))
@JsonSerializable(typeof([]string))
@JsonSerializable(typeof(int32))
@JsonSerializable(typeof(int64))
@JsonSerializable(typeof(bool))
@JsonSerializable(typeof(float64))
@JsonSerializable(typeof(DateTimeOffset))
partial class ServerJsonContext : JsonSerializerContext {
    shared {
        /// Default (non-web) options used for audit lines and SSE payloads; matches the
        /// `JsonSerializer.Serialize(value)` defaults the server used before AOT.
        prop Options JsonSerializerOptions {
            get {
                return options ??= CreateOptions()
            }
        }

        private var options JsonSerializerOptions? = nil

        private func CreateOptions() JsonSerializerOptions {
            let options = JsonSerializerOptions{TypeInfoResolver: ServerJsonContext.Default}
            options.MakeReadOnly()
            return options
        }

        func Serialize(value object?) string {
            if value == nil {
                return "null"
            }
            return JsonSerializer.Serialize(value, Options.GetTypeInfo(value.GetType()))
        }
    }
}

/// Never instantiated. G# can't yet put a constructed generic inside an attribute's
/// `typeof(...)` (the JSON generator sees no constructor arguments), so generic
/// root types are reached transitively through these properties instead.
internal class ServerJsonGenericRoots {
    prop Entry Dictionary[string, object]?
    prop Sorted SortedDictionary[string, object]?
}
