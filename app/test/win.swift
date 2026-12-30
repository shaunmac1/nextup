import CoreGraphics
import Foundation
for w in CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as! [[String: Any]] where (w["kCGWindowOwnerName"] as? String ?? "") == "Next Up" { let b = w["kCGWindowBounds"] as! [String: Any]; if (b["Width"] as! NSNumber).intValue > 200 { print(b["X"]!, b["Y"]!, b["Width"]!, b["Height"]!); break } }
