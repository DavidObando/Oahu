package Oahu.SystemManagement

class HardwareId {
    shared {
        func GetCpuId() string? -> WmiValues.Get(WmiValues.CpuKey)

        func GetDiskId() string? -> WmiValues.Get(WmiValues.DiskKey)

        func GetMotherboardId() string? -> WmiValues.Get(WmiValues.BoardSerialKey)

        func GetMotherboardPnpDeviceId() string? -> WmiValues.Get(WmiValues.BoardPnpKey)
    }
}
