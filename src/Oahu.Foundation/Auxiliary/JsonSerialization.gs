package Oahu.Aux

import System.IO
import System.Text.Encodings.Web
import System.Text.Json
import System.Text.Json.Serialization
import System.Text.Json.Serialization.Metadata
import System.Threading.Tasks

class JsonSerialization {
    shared {
        /// Options for settings files. Type metadata comes from the caller's
        /// source-generated context (Native AOT has no reflection-based serializer);
        /// that context must enable `UseStringEnumConverter` so enums stay strings.
        func CreateSerializerOptions(resolver IJsonTypeInfoResolver) JsonSerializerOptions {
            let options = JsonSerializerOptions{
                TypeInfoResolver: resolver,
                WriteIndented: true,
                ReadCommentHandling: JsonCommentHandling.Skip,
                AllowTrailingCommas: true,
                Encoder: JavaScriptEncoder.UnsafeRelaxedJsonEscaping
            }
            options.MakeReadOnly()
            return options
        }
    }
}

func (obj T) ToJsonFile[T](path string, typeInfo JsonTypeInfo[T]) {
    using let fs = FileStream(path, FileMode.Create)
    let task = Task.Run(
        async () -> {
            await JsonSerializer.SerializeAsync(fs, obj, typeInfo)
        }
    )
    task.Wait()
}

func (obj object) ToJsonFile(path string, typeInfo JsonTypeInfo) {
    using let fs = FileStream(path, FileMode.Create)
    let task = Task.Run(
        async () -> {
            await JsonSerializer.SerializeAsync(fs, obj, typeInfo)
        }
    )
    task.Wait()
}

func (path string) FromJsonFile[T](typeInfo JsonTypeInfo[T]) T {
    using let fs = FileStream(path, FileMode.Open, FileAccess.Read)
    let task = Task.Run(async () -> await JsonSerializer.DeserializeAsync(fs, typeInfo))
    return task.Result
}
