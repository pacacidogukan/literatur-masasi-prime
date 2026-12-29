import SwiftUI
import WidgetKit
import UIKit

struct PhotoEntry: TimelineEntry {
    let date = Date()
}

struct PhotoProvider: TimelineProvider {
    func placeholder(in context: Context) -> PhotoEntry { PhotoEntry() }
    func getSnapshot(in context: Context, completion: @escaping (PhotoEntry) -> Void) {
        completion(PhotoEntry())
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<PhotoEntry>) -> Void) {
        completion(Timeline(entries: [PhotoEntry()], policy: .never))
    }
}

@main
struct PhotoWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "PrimePhotoSearch", provider: PhotoProvider()) { _ in
            VStack(alignment: .leading, spacing: 6) {
                Text("Prime").font(.headline).bold()
                Spacer(minLength: 2)
                Image(systemName: "camera").font(.system(size: 30, weight: .medium))
                Text("Fotoğrafla Ara").font(.subheadline.bold()).minimumScaleFactor(0.75)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .foregroundStyle(.white)
            .containerBackground(for: .widget) {
                Color(red: 1, green: 49.0/255, blue: 49.0/255)
            }
            .widgetURL(URL(string: "lmprime://photo-search"))
        }
        .configurationDisplayName("Fotoğrafla Ara")
        .description("Prime’da kamerayla veya galeriden marka kampanyalarını ara.")
        .supportedFamilies(UIDevice.current.userInterfaceIdiom == .phone ? [.systemSmall] : [])
    }
}
