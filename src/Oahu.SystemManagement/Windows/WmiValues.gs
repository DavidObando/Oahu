package Oahu.SystemManagement

import System
import System.Collections.Generic
import System.Diagnostics
import System.IO
import System.Text
import SystemObject = System.Object

/// Reads the four WMI values behind the Windows hardware id. Native AOT has no
/// built-in COM interop (which System.Management needs), so the query runs through
/// Windows PowerShell's `Get-CimInstance`. Same WMI provider, same strings, so the
/// configuration-encryption token derived from them is unchanged.
class WmiValues {
    shared {
        const CpuKey string = "cpu"
        const DiskKey string = "disk"
        const BoardSerialKey string = "board"
        const BoardPnpKey string = "pnp"

        /// Values are UTF-16 base64 so whitespace and non-ASCII survive the pipe exactly.
        /// `-` marks "no value", which the old System.Management code turned into "".
        private const Script string = `$ErrorActionPreference = 'Stop'
function E($v) { if ($null -eq $v) { '-' } else { [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes([string]$v)) } }
$cpu = '-'; try { foreach ($p in @(Get-CimInstance -ClassName Win32_Processor)) { if ($null -eq $p.ProcessorId) { $cpu = '-'; break }; $cpu = E $p.ProcessorId } } catch { $cpu = '-' }
$disk = '-'; try { $disk = E (Get-CimInstance -ClassName Win32_LogicalDisk -Filter "DeviceID='C:'").VolumeSerialNumber } catch { }
$board = '-'; try { $board = E (@(Get-CimInstance -ClassName Win32_BaseBoard) | Select-Object -First 1).SerialNumber } catch { }
$pnp = '-'; try { $pnp = E (@(Get-CimInstance -ClassName Win32_MotherboardDevice) | Select-Object -First 1).PNPDeviceID } catch { }
"cpu=$cpu"; "disk=$disk"; "board=$board"; "pnp=$pnp"
`

        private let Sync object = SystemObject()
        private var cached IReadOnlyDictionary[string, string]? = nil

        /// The value for [`key`](paramref), or "" when WMI had none or could not be queried.
        func Get(key string) string {
            lock Sync {
                cached ??= Query()
                return if cached!!.TryGetValue(key, out var value) { value } else { string.Empty }
            }
        }

        /// Decodes the script's `key=base64` lines; `-` and malformed values become "".
        func Parse(output string?) IReadOnlyDictionary[string, string] {
            let values = Dictionary[string, string](StringComparer.Ordinal)
            if output == nil {
                return values
            }
            for line in output.Split('\n') {
                let trimmed = line.Trim()
                let eq = trimmed.IndexOf('=')
                if eq <= 0 {
                    continue
                }
                let encoded = trimmed.Substring(eq + 1)
                var value = string.Empty
                if encoded != "-" {
                    try {
                        value = Encoding.Unicode.GetString(Convert.FromBase64String(encoded))
                    } catch (FormatException) {
                        value = string.Empty
                    }
                }
                values[trimmed.Substring(0, eq)] = value
            }
            return values
        }

        private func Query() IReadOnlyDictionary[string, string] {
            try {
                let powershell = Path.Combine(Environment.SystemDirectory, "WindowsPowerShell", "v1.0", "powershell.exe")
                let info = ProcessStartInfo(powershell){
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    StandardOutputEncoding = Encoding.UTF8
                }
                for arg in []string{
                    "-NoLogo",
                    "-NoProfile",
                    "-NonInteractive",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-EncodedCommand",
                    Convert.ToBase64String(Encoding.Unicode.GetBytes(Script))
                } {
                    info.ArgumentList.Add(arg)
                }
                using let process = Process.Start(info)!!
                let stderr = process.StandardError.ReadToEndAsync()
                let output = process.StandardOutput.ReadToEnd()
                if !process.WaitForExit(60000) {
                    process.Kill(true)
                    return Dictionary[string, string]()
                }
                let _ = stderr.Result
                return Parse(output)
            } catch (Exception) {
                return Dictionary[string, string]()
            }
        }
    }
}
