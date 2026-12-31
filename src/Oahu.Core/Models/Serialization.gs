package Oahu.Audible.Json

import Oahu.Aux
import Oahu.Aux.Extensions
import Oahu.Core
import System
import System.Text.Json

open class Serialization[T] {
    func Serialize() string {
        return JsonSerializer.Serialize(this, CoreJsonContext.Options.GetTypeInfo(typeof(T)))
    }

    shared {
        func Deserialize(json string?) T {
            try {
                return JsonSerializer.Deserialize(json!!, CoreJsonContext.TypeInfo[T]())
            } catch (exc Exception) {
                Logging.Log(1, typeof(Serialization[T]), () -> exc.Summary())
                return default(T)
            }
        }
    }
}
