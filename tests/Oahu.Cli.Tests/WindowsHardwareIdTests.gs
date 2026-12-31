package Oahu.Cli.Tests

import Oahu.SystemManagement
import System
import System.Management
import System.Text
import Xunit

/// The Windows hardware id keys profile encryption, so the AOT-safe PowerShell/WMI
/// path must return exactly what System.Management returned before Native AOT.
class WindowsHardwareIdTests {
    @Fact
    func Parse_Decodes_Values_Exactly_And_Maps_Missing_To_Empty() {
        let padded = Convert.ToBase64String(Encoding.Unicode.GetBytes(" Serial é  "))
        let values = WmiValues.Parse("cpu=$padded\r\ndisk=-\r\nboard=not base64!\r\nnoise\r\n")
        Assert.Equal(" Serial é  ", values["cpu"])
        Assert.Equal(string.Empty, values["disk"])
        Assert.Equal(string.Empty, values["board"])
        Assert.False(values.ContainsKey("pnp"))
    }

    @Fact
    func Matches_System_Management_On_Windows() {
        if !OperatingSystem.IsWindows() {
            return
        }
        let provider = WinHardwareIdProvider()
        Assert.Equal(LegacyCpuId(), provider.GetCpuId())
        Assert.Equal(LegacyDiskId(), provider.GetDiskId())
        Assert.Equal(LegacyFirst("Win32_BaseBoard", "SerialNumber"), provider.GetMotherboardId())
        Assert.Equal(LegacyFirst("Win32_MotherboardDevice", "PNPDeviceID"), provider.GetMotherboardPnpDeviceId())
        Assert.False(string.IsNullOrWhiteSpace(provider.GetCpuId()))
    }

    shared {
        /// The pre-AOT System.Management queries (nil normalized to "", which the
        /// configuration token treats identically).
        private func LegacyCpuId() string {
            try {
                var id = string.Empty
                for mo ManagementObject in ManagementObjectSearcher("Select * From Win32_processor").Get() {
                    id = mo["ProcessorID"]!!.ToString()!!
                }
                return id
            } catch (Exception) {
                return string.Empty
            }
        }

        private func LegacyDiskId() string {
            try {
                let disk = ManagementObject("win32_logicaldisk.deviceid=\"c:\"")
                disk.Get()
                return disk["VolumeSerialNumber"]!!.ToString()!!
            } catch (Exception) {
                return string.Empty
            }
        }

        private func LegacyFirst(wmiClass string, property string) string {
            try {
                for mo ManagementObject in ManagementObjectSearcher("root\\CIMV2", "SELECT * FROM $wmiClass").Get() {
                    return mo[property]?.ToString() ?? string.Empty
                }
                return string.Empty
            } catch (Exception) {
                return string.Empty
            }
        }
    }
}
