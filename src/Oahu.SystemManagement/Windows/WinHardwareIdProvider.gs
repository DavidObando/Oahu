package Oahu.SystemManagement

import Oahu.CommonTypes

class WinHardwareIdProvider : IHardwareIdProvider {
    func GetCpuId() string? -> HardwareId.GetCpuId()

    func GetMotherboardId() string? -> HardwareId.GetMotherboardId()

    func GetMotherboardPnpDeviceId() string? -> HardwareId.GetMotherboardPnpDeviceId()

    func GetDiskId() string? -> HardwareId.GetDiskId()
}
