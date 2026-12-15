# Prime App Store ön incelemesi

Her adayda GitHub Actions’taki **Prime iOS checks** sonucunu ve test edilen commit’i kaydedin.

| Kontrol | Kanıt |
| --- | --- |
| Mağaza metni | Yerel taslağın alanları ve uzunlukları. Main üzerinde fastlane precheck ile App Store Connect’te kayıtlı metin. |
| Kullanıcı akışları | Chromium ve WebKit sonuçları, iPhone ve iPad XCUITest sonuçları, uygulama ekran görüntüleri. |
| Gizlilik | Release arşivinden `prime-archive-privacy.json`. Bu beyanı uygulamanın ve sunucunun veri işleme davranışı, gizlilik politikası ve App Store Connect’teki App Privacy cevaplarıyla kontrol edin. Xcode Organizer’da arşivden **Generate Privacy Report** ile Apple raporunu açın. |
| TestFlight | Apple işleme durumu ve mevcut iç test grubuna dağıtım. Fiziksel cihazdaki kurulum sonucunu ayrıca kaydedin. |

Kullanım analitiği varsayılan olarak kapalıdır. Profil → Gizlilik bölümünde açık izin verilince ekran ve kampanya etkileşimleri rastgele bir analitik kimliğiyle toplanabilir. İzin geri çekildiğinde kuyruk temizlenir ve yeni olay gönderilmez. Temiz kurulumda ve önceki sürümden güncellemede, analitik kapalıyken kod açma isteğine analitik bilgisi eklenmediğini doğrulayın.

Arşiv ve App Store Connect’te `ProductInteraction` ve `DeviceID` için kullanıcıyla bağlantı beyanı ile `Analytics` ve `App Functionality` amaçlarını karşılaştırın. Reklam amaçlı takip kapalıdır. Profil → Gizlilik bağlantısını ve Profil → Kullanıcı Sözleşmesi içindeki Apple standart lisansını açın. App Store Connect → App Information → License Agreement alanında standart lisansı doğrulayın.

## Bağımsız cihaz incelemesi

Adayı iPhone ve iPad’e TestFlight’tan temiz kurun. Mağaza açıklaması ve görsellerini okuyup uygulamayı inceleme notlarına bakmadan açın. Takıldığınız noktaları kaydedin.

- **2.1** · Hesap girişi olmadan açılış, Wi‑Fi ve mobil veri, bağlantı kesilmesi ve yeniden deneme. Ana Sayfa, Kampanyalar, kategori ve marka geçişleri, arama, filtreler, sıralama, favoriler ve boş sonuç.
- **2.1 ve 2.3** · Kampanya koşulları, gerçek veya tahmini bitiş bilgisi, kaynak bağlantıları, beyaz düğmeyi sağa sürükleyip bırakarak kod panelini açma, kod alındığında otomatik kopyalama ve paneldeki ayrı kampanya bağlantısı, ilgili teklif veya satıcıya geçiş ve uygulamaya dönüş. “Kaynak bilgileri” altında yalnızca bir “Son güncelleme” satırı bulunur. Son güncelleme Türkiye saatiyle tek bir tarih ve saat gösterir. Trendyol ve Hepsiburada satıcı statüsünün kampanya detayında marka ve site kapsüllerinin yanında üçüncü kapsül olarak gösterildiğini iki cihazda doğrulayın. Kırmızı alana ve beyaz düğmeye dokunmak paneli açmamalı. Düğmeyi sağ uçta tutarken panel kapalı kalmalı. Bıraktıktan sonra açılan panel ilk görünümünde kodu göstermeli ve panelin beyaz zemini iOS alt güvenli alanına kadar devam etmeli. VoiceOver açıkken sürgünün beyaz düğmesine ilerleyin. Bu düğme Kampanya kodunu göster olarak okunmalı. Çift dokunun. Odak koda geçmeli, kapatınca düğmeye dönmeli. Harici klavyede Tab, Enter ve Escape ile aynı akışı doğrulayın. Kod sonucu geldikten ve uygulama arka plandan döndükten sonra panel kapatma düğmesi kullanılana kadar açık kalmalı.
- **2.3.3** · Mağaza görsellerindeki ekran ve davranışların bu sürümde yeniden üretilebilmesi. Her cihaz ailesini kendi mağaza görselleriyle karşılaştırın.
- **4.2, 4.3(a), 4.3(b), 4.2.6** · Kampanya keşfi, filtreleme, kaynak doğrulama ve favori akışlarında kullanıcı değerini gösteren gerçek bir örnek kaydedin. Önceki inceleme mesajındaki dokuz soruya ürün, kod/şablon kökeni ve yayıncı hakkında doğrulanabilir kanıtlarla yanıt verin.
- **5.1 ve 5.2** · Profilde gizlilik, isteğe bağlı geri bildirim ve veri silme. App Privacy etiketleri, canlı destek, marka görselleri ve satıcı statüsü metni için kullanım izni/kaynak kayıtları.

Her bulguya build numarasını, cihaz ve işletim sistemini, Apple maddesini, önem derecesini, adımları, beklenen ve gerçekleşen sonucu, ekran görüntüsünü ve yeniden test sonucunu yazın. Açılmayan uygulama, ana işlev kaybı, yanlış mağaza beyanı ve eksik yetki kanıtını gönderimden önce çözün.

[App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) · [Cihaz kontrolü](https://developer.apple.com/help/app-review/before-submitting-for-review/test-compatible-devices/) · [App Privacy](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy)
