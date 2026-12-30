// Records every output of the test sound card and says how loud each one was. usage: ears <device uid> <seconds>
import AVFoundation
import CoreAudio
let a = CommandLine.arguments
var ad = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyDevices, mScope: kAudioObjectPropertyScopeGlobal, mElement: 0), n: UInt32 = 0
AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &ad, 0, nil, &n); var ids = [AudioDeviceID](repeating: 0, count: Int(n) / 4); AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &ad, 0, nil, &n, &ids)
func uid(_ i: AudioDeviceID) -> String { var x = AudioObjectPropertyAddress(mSelector: kAudioDevicePropertyDeviceUID, mScope: kAudioObjectPropertyScopeGlobal, mElement: 0), s = UInt32(MemoryLayout<CFString?>.size), v: Unmanaged<CFString>?; AudioObjectGetPropertyData(i, &x, 0, nil, &s, &v); return v?.takeRetainedValue() as String? ?? "" }
guard let dev = ids.first(where: { uid($0) == a[1] }) else { print("no such card"); exit(2) }
var peak = [Float](repeating: 0, count: 64), chans = 0, cb: AudioDeviceIOProcID?
let q = DispatchQueue(label: "ears")
let r = AudioDeviceCreateIOProcIDWithBlock(&cb, dev, q) { _, input, _, _, _ in
    var c = 0; for b in UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: input)) { let k = Int(b.mNumberChannels), f = Int(b.mDataByteSize) / 4 / max(1, k); if let d = b.mData?.assumingMemoryBound(to: Float.self) { for ch in 0..<k where c + ch < 64 { for i in 0..<f { peak[c + ch] = max(peak[c + ch], abs(d[i * k + ch])) } } }; c += k }; chans = max(chans, c) }
guard r == 0, AudioDeviceStart(dev, cb) == 0 else { print("can't record", r); exit(2) }
Thread.sleep(forTimeInterval: Double(a[2])!); AudioDeviceStop(dev, cb)
q.sync { print("EARS", (0..<max(chans, 1)).map { String(format: "%.3f", peak[$0]) }.joined(separator: " ")) }
