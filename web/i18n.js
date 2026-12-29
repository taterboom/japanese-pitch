window.I18N = (function () {
  var LANGS = [
    ["ja", "日本語"], ["zh", "中文"], ["en", "English"],
    ["id", "Bahasa Indonesia"], ["ko", "한국어"], ["th", "ไทย"], ["vi", "Tiếng Việt"]
  ];
  var D = {
    title: {ja:"44san 音調ラボ — 日本語の読みと音調予測",zh:"44san 音調ラボ — 日语读音与音调预测",en:"44san Pitch Lab — Japanese reading & pitch-accent predictor",id:"44san Pitch Lab — Prediksi bacaan & aksen nada bahasa Jepang",ko:"44san 피치 랩 — 일본어 읽기와 음조 예측",th:"44san Pitch Lab — ทำนายการอ่านและระดับเสียงภาษาญี่ปุ่น",vi:"44san Pitch Lab — Dự đoán cách đọc & trọng âm tiếng Nhật"},
    sub: {ja:"日本語を入力すると、ふりがなと東京式のピッチアクセントを自動で付けます。モデルはブラウザ内で動作し、テキストは送信されません。",zh:"输入任意日语，自动标注振假名和东京式高低音调。模型在浏览器本地运行，不上传文本。",en:"Type any Japanese text to get furigana and Tokyo-style pitch accent automatically. The model runs locally in your browser; your text is never uploaded.",id:"Ketik teks bahasa Jepang apa pun untuk mendapatkan furigana dan aksen nada gaya Tokyo secara otomatis. Model berjalan lokal di browser; teks Anda tidak diunggah.",ko:"일본어를 입력하면 후리가나와 도쿄식 피치 액센트를 자동으로 표시합니다. 모델은 브라우저에서 로컬로 실행되며 텍스트는 업로드되지 않습니다.",th:"พิมพ์ข้อความภาษาญี่ปุ่นเพื่อรับฟุริงานะและระดับเสียงแบบโตเกียวโดยอัตโนมัติ โมเดลทำงานในเบราว์เซอร์ของคุณ ข้อความจะไม่ถูกอัปโหลด",vi:"Nhập văn bản tiếng Nhật bất kỳ để tự động có furigana và trọng âm kiểu Tokyo. Mô hình chạy cục bộ trong trình duyệt; văn bản của bạn không bị tải lên."},
    preset1: {ja:"例文 1",zh:"例句 1",en:"Example 1",id:"Contoh 1",ko:"예문 1",th:"ตัวอย่าง 1",vi:"Ví dụ 1"},
    preset2: {ja:"例文 2 · 仕事",zh:"例句 2 · 工作",en:"Example 2 · Work",id:"Contoh 2 · Kerja",ko:"예문 2 · 업무",th:"ตัวอย่าง 2 · งาน",vi:"Ví dụ 2 · Công việc"},
    preset3: {ja:"例文 3 · 日常",zh:"例句 3 · 日常",en:"Example 3 · Daily",id:"Contoh 3 · Harian",ko:"예문 3 · 일상",th:"ตัวอย่าง 3 · ชีวิตประจำวัน",vi:"Ví dụ 3 · Hằng ngày"},
    modeReadings: {ja:"ふりがな",zh:"振假名",en:"Furigana",id:"Furigana",ko:"후리가나",th:"ฟุริงานะ",vi:"Furigana"},
    modeProns: {ja:"実際の発音",zh:"实际发音",en:"Actual pronunciation",id:"Pelafalan sebenarnya",ko:"실제 발음",th:"การออกเสียงจริง",vi:"Phát âm thực tế"},
    empty: {ja:"モデルの読み込みが終わると、ここに結果が表示されます。",zh:"模型加载完成后，这里会显示标注结果。",en:"Results will appear here once the model has loaded.",id:"Hasil akan muncul di sini setelah model dimuat.",ko:"모델 로딩이 끝나면 여기에 결과가 표시됩니다.",th:"ผลลัพธ์จะแสดงที่นี่เมื่อโมเดลโหลดเสร็จ",vi:"Kết quả sẽ hiện ở đây sau khi mô hình tải xong."},
    legendHigh: {ja:"高い音",zh:"高音",en:"High",id:"Tinggi",ko:"높은 음",th:"เสียงสูง",vi:"Cao"},
    legendLow: {ja:"低い音",zh:"低音",en:"Low",id:"Rendah",ko:"낮은 음",th:"เสียงต่ำ",vi:"Thấp"},
    legendDown: {ja:"下がり目",zh:"音调下降点",en:"Downstep",id:"Titik turun",ko:"하강 지점",th:"จุดเสียงตก",vi:"Điểm hạ giọng"},
    legendPhrase: {ja:"アクセント句",zh:"一个音调短语",en:"One accent phrase",id:"Satu frasa aksen",ko:"하나의 액센트 구",th:"หนึ่งวลีระดับเสียง",vi:"Một cụm trọng âm"},
    footer1: {ja:"音調はモデルの予測で、正解ではありません。文全体の音調が完全に一致する率は約74%で、間違うこともあります。聞き取りと合わせて判断してください。",zh:"音调为模型预测，不是标准答案：整句音调完全匹配率约 74%，个别句子可能标错，请结合听力判断。",en:"Pitch accent is a model prediction, not ground truth: whole-sentence pitch matches exactly about 74% of the time, so some sentences may be marked wrong. Use it alongside listening.",id:"Aksen nada adalah prediksi model, bukan jawaban pasti: kecocokan nada satu kalimat penuh sekitar 74%, jadi sebagian kalimat bisa salah. Nilai bersama dengan mendengarkan.",ko:"음조는 모델의 예측이며 정답이 아닙니다. 문장 전체 음조가 완전히 일치하는 비율은 약 74%로, 일부 문장은 틀릴 수 있습니다. 듣기와 함께 판단하세요.",th:"ระดับเสียงเป็นการทำนายของโมเดล ไม่ใช่คำตอบที่ถูกต้องแน่นอน ความตรงกันของทั้งประโยคอยู่ที่ประมาณ 74% บางประโยคอาจผิด โปรดใช้ร่วมกับการฟัง",vi:"Trọng âm là dự đoán của mô hình, không phải đáp án chuẩn: độ khớp trọng âm toàn câu khoảng 74%, một số câu có thể sai. Hãy kết hợp với nghe để phán đoán."},
    footer2: {ja:"Powered by {mecari} (Apache License 2.0) — 日本語の読みと音調の予測エンジン。Google の公式製品ではありません。初回は約34MB（エンジン＋モデル）をダウンロードし、以降はブラウザキャッシュを使います。「実際の発音」への切替で約31MB追加されます。",zh:"Powered by {mecari} (Apache License 2.0) — 日语读音与音调预测引擎。非 Google 官方产品。首次加载需下载约 34MB（引擎 + 模型），之后走浏览器缓存；切换「实际发音」会再下载约 31MB。",en:"Powered by {mecari} (Apache License 2.0), a Japanese reading and pitch-accent predictor. Not an official Google product. First load downloads about 34 MB (engine + model), then uses the browser cache; switching to \"Actual pronunciation\" downloads about 31 MB more.",id:"Powered by {mecari} (Apache License 2.0), prediktor bacaan dan aksen nada bahasa Jepang. Bukan produk resmi Google. Muat pertama mengunduh sekitar 34 MB (mesin + model), lalu memakai cache browser; beralih ke \"Pelafalan sebenarnya\" mengunduh sekitar 31 MB lagi.",ko:"Powered by {mecari} (Apache License 2.0) — 일본어 읽기와 음조 예측 엔진. Google 공식 제품이 아닙니다. 처음 로딩 시 약 34MB(엔진+모델)를 다운로드하고 이후에는 브라우저 캐시를 사용합니다. \"실제 발음\"으로 전환하면 약 31MB가 추가됩니다.",th:"Powered by {mecari} (Apache License 2.0) เอนจินทำนายการอ่านและระดับเสียงภาษาญี่ปุ่น ไม่ใช่ผลิตภัณฑ์ทางการของ Google โหลดครั้งแรกดาวน์โหลดประมาณ 34 MB (เอนจิน+โมเดล) จากนั้นใช้แคชเบราว์เซอร์ การสลับไป \"การออกเสียงจริง\" จะดาวน์โหลดเพิ่มประมาณ 31 MB",vi:"Powered by {mecari} (Apache License 2.0), bộ máy dự đoán cách đọc và trọng âm tiếng Nhật. Không phải sản phẩm chính thức của Google. Lần đầu tải khoảng 34 MB (bộ máy + mô hình), sau đó dùng bộ nhớ đệm trình duyệt; chuyển sang \"Phát âm thực tế\" sẽ tải thêm khoảng 31 MB."},
    downloading: {ja:"ダウンロード中",zh:"下载",en:"Downloading",id:"Mengunduh",ko:"다운로드 중",th:"กำลังดาวน์โหลด",vi:"Đang tải"},
    fromCache: {ja:"キャッシュから読み込み中",zh:"从缓存加载",en:"Loading from cache",id:"Memuat dari cache",ko:"캐시에서 로딩 중",th:"กำลังโหลดจากแคช",vi:"Đang tải từ bộ nhớ đệm"},
    initializing: {ja:"初期化中",zh:"正在初始化",en:"Initializing",id:"Menginisialisasi",ko:"초기화 중",th:"กำลังเริ่มต้น",vi:"Đang khởi tạo"},
    analyzeFailed: {ja:"解析失敗",zh:"分析失败",en:"Analysis failed",id:"Analisis gagal",ko:"분석 실패",th:"วิเคราะห์ไม่สำเร็จ",vi:"Phân tích thất bại"},
    ready: {ja:"準備完了",zh:"就绪",en:"Ready",id:"Siap",ko:"준비 완료",th:"พร้อม",vi:"Sẵn sàng"},
    localRun: {ja:"ローカル実行",zh:"本地运行",en:"runs locally",id:"berjalan lokal",ko:"로컬 실행",th:"ทำงานในเครื่อง",vi:"chạy cục bộ"},
    loadingEngine: {ja:"Mecari エンジンを読み込み中（約4MB）…",zh:"正在加载 Mecari 引擎（约 4MB）…",en:"Loading the Mecari engine (~4 MB)…",id:"Memuat mesin Mecari (~4 MB)…",ko:"Mecari 엔진 로딩 중(약 4MB)…",th:"กำลังโหลดเอนจิน Mecari (~4 MB)…",vi:"Đang tải bộ máy Mecari (~4 MB)…"},
    loadFailed: {ja:"読み込み失敗",zh:"加载失败",en:"Loading failed",id:"Gagal memuat",ko:"로딩 실패",th:"โหลดไม่สำเร็จ",vi:"Tải thất bại"},
    networkHint: {ja:"通信環境を確認して、ページを再読み込みしてください。",zh:"请检查网络后刷新页面。",en:"Check your connection, then reload the page.",id:"Periksa koneksi Anda, lalu muat ulang halaman.",ko:"네트워크 연결을 확인한 뒤 페이지를 새로고침하세요.",th:"โปรดตรวจสอบการเชื่อมต่อ แล้วโหลดหน้าใหม่",vi:"Vui lòng kiểm tra kết nối mạng rồi tải lại trang."},
    modelReadings: {ja:"ふりがなモデル",zh:"振假名模型",en:"Furigana model",id:"Model furigana",ko:"후리가나 모델",th:"โมเดลฟุริงานะ",vi:"Mô hình furigana"},
    modelProns: {ja:"発音モデル",zh:"实际发音模型",en:"Pronunciation model",id:"Model pelafalan",ko:"발음 모델",th:"โมเดลการออกเสียง",vi:"Mô hình phát âm"},
    modelAligner: {ja:"整列モデル",zh:"对齐模型",en:"Aligner model",id:"Model penyelarasan",ko:"정렬 모델",th:"โมเดลจัดแนว",vi:"Mô hình căn chỉnh"},
    emptyInput: {ja:"日本語を入力すると、ここにふりがなと音調が表示されます。",zh:"输入日语后，这里会显示振假名和音调。",en:"Type Japanese and furigana with pitch accent will appear here.",id:"Ketik bahasa Jepang dan furigana beserta aksen nada akan muncul di sini.",ko:"일본어를 입력하면 여기에 후리가나와 음조가 표시됩니다.",th:"พิมพ์ภาษาญี่ปุ่นแล้วฟุริงานะพร้อมระดับเสียงจะแสดงที่นี่",vi:"Nhập tiếng Nhật, furigana và trọng âm sẽ hiện ở đây."},
    outOfMemory: {ja:"メモリ不足",zh:"内存不足",en:"Out of memory",id:"Memori tidak cukup",ko:"메모리 부족",th:"หน่วยความจำไม่พอ",vi:"Hết bộ nhớ"},
    speak: {ja:"読み上げ",zh:"朗读",en:"Read aloud",id:"Bacakan",ko:"읽어 주기",th:"อ่านออกเสียง",vi:"Đọc to"},
    stop: {ja:"停止",zh:"停止",en:"Stop",id:"Berhenti",ko:"정지",th:"หยุด",vi:"Dừng"},
    ttsNote: {ja:"読み上げは端末の日本語音声を使うため、画面の表示と読みが違うことがあります。",zh:"朗读使用设备自带的日语语音，读法可能与标注不同。",en:"Read-aloud uses a Japanese voice on your device, so its reading may differ from the annotation shown.",id:"Fitur bacakan memakai suara bahasa Jepang di perangkat Anda, jadi bacaannya bisa berbeda dari anotasi yang ditampilkan.",ko:"읽어 주기는 기기의 일본어 음성을 사용하므로 화면의 표기와 읽는 법이 다를 수 있습니다.",th:"การอ่านออกเสียงใช้เสียงภาษาญี่ปุ่นในอุปกรณ์ของคุณ จึงอาจอ่านต่างจากที่แสดงไว้",vi:"Tính năng đọc to dùng giọng tiếng Nhật có trên thiết bị, nên cách đọc có thể khác với chú thích hiển thị."},
    ownVoice: {ja:"読み上げに yamato の声を使う",zh:"朗读使用 yamato 声音",en:"Read aloud with the yamato voice",id:"Bacakan dengan suara yamato",ko:"읽어 주기에 yamato 음성 사용",th:"อ่านออกเสียงด้วยเสียง yamato",vi:"Đọc to bằng giọng yamato"},
    voiceNote: {ja:"拡張機能に入っている合成音声（chibi-tts）で、画面の読みとアクセントのとおりに読みます。音の下がりが 1 拍ほど遅れて聞こえることがあります。オフにすると端末の日本語音声を使い、画面の表示と読みが違うことがあります。",zh:"插件自带的合成语音（chibi-tts），读音和音调跟随面板显示，音高下降有时会晚一拍。关闭后使用设备自带的日语语音，读法可能与标注不同。",en:"A synthetic voice in the extension (chibi-tts) that follows the reading and pitch shown; a fall may sound about one mora late. When off, a Japanese voice on your device reads, and its reading may differ from the annotation.",id:"Suara sintetis di dalam ekstensi (chibi-tts) yang mengikuti bacaan dan nada yang ditampilkan; penurunan nada bisa terdengar terlambat sekitar satu mora. Jika dimatikan, suara bahasa Jepang di perangkat Anda yang dipakai, dan bacaannya bisa berbeda dari anotasi.",ko:"확장 프로그램에 들어 있는 합성 음성(chibi-tts)으로, 화면에 표시된 읽는 법과 악센트를 따릅니다. 음이 내려가는 위치가 한 박 정도 늦게 들릴 수 있습니다. 끄면 기기의 일본어 음성을 사용하며, 화면의 표기와 읽는 법이 다를 수 있습니다.",th:"เสียงสังเคราะห์ในส่วนขยาย (chibi-tts) ซึ่งอ่านตามคำอ่านและระดับเสียงที่แสดงไว้ เสียงอาจลดลงช้าไปราวหนึ่งโมรา หากปิด จะใช้เสียงภาษาญี่ปุ่นในอุปกรณ์ของคุณ ซึ่งอาจอ่านต่างจากที่แสดงไว้",vi:"Giọng tổng hợp có sẵn trong tiện ích (chibi-tts), đọc theo cách đọc và cao độ đang hiển thị; chỗ hạ giọng đôi khi nghe chậm khoảng một phách. Khi tắt, tiện ích dùng giọng tiếng Nhật trên thiết bị, và cách đọc có thể khác với chú thích."},
    privacy: {ja:"プライバシー",zh:"隐私说明",en:"Privacy",id:"Privasi",ko:"개인정보 보호",th:"ความเป็นส่วนตัว",vi:"Quyền riêng tư"},
    noVoice: {ja:"この端末には日本語の音声がありません。システムの設定で日本語の音声を追加すると、読み上げを使えます。ブラウザのオンライン音声は、テキストが送信されるため使いません。",zh:"这台设备上没有日语语音。在系统设置里添加日语语音后，就能朗读。浏览器的在线语音会把文本发送出去，所以不使用。",en:"This device has no Japanese voice. Add one in your system settings to use read-aloud. The browser's online voices are not used, because they would send your text.",id:"Perangkat ini tidak punya suara bahasa Jepang. Tambahkan di pengaturan sistem untuk memakai fitur bacakan. Suara online browser tidak dipakai karena akan mengirim teks Anda.",ko:"이 기기에는 일본어 음성이 없습니다. 시스템 설정에서 일본어 음성을 추가하면 읽어 주기를 사용할 수 있습니다. 브라우저의 온라인 음성은 텍스트가 전송되므로 사용하지 않습니다.",th:"อุปกรณ์นี้ไม่มีเสียงภาษาญี่ปุ่น เพิ่มได้ในการตั้งค่าระบบเพื่อใช้การอ่านออกเสียง เราไม่ใช้เสียงออนไลน์ของเบราว์เซอร์ เพราะจะส่งข้อความของคุณออกไป",vi:"Thiết bị này không có giọng tiếng Nhật. Hãy thêm trong cài đặt hệ thống để dùng tính năng đọc to. Giọng trực tuyến của trình duyệt không được dùng vì sẽ gửi văn bản của bạn đi."},
    /* word lookup */
    language: {ja:"表示言語",zh:"界面语言",en:"Language",id:"Bahasa",ko:"언어",th:"ภาษา",vi:"Ngôn ngữ"},
    dictShow: {ja:"単語と意味を表示",zh:"显示分词与释义",en:"Show words & meanings",id:"Tampilkan kata & arti",ko:"단어와 뜻 보기",th:"แสดงคำและความหมาย",vi:"Hiện từ và nghĩa"},
    dictSize: {ja:"初回のみ辞書（約 {mb} MB）をダウンロードします。検索は端末内で行われます。",zh:"首次需下载词库约 {mb} MB，之后在本机查词，不上传。",en:"Downloads a ~{mb} MB dictionary once. Lookups then run on your device.",id:"Mengunduh kamus ~{mb} MB sekali saja. Pencarian berjalan di perangkat Anda.",ko:"처음 한 번 사전(약 {mb}MB)을 내려받습니다. 검색은 기기에서 실행됩니다.",th:"ดาวน์โหลดพจนานุกรม ~{mb} MB ครั้งเดียว การค้นหาทำงานในเครื่องของคุณ",vi:"Tải từ điển ~{mb} MB một lần. Việc tra từ chạy trên thiết bị của bạn."},
    dictDownloading: {ja:"辞書をダウンロード中",zh:"正在下载词库",en:"Downloading dictionary",id:"Mengunduh kamus",ko:"사전 다운로드 중",th:"กำลังดาวน์โหลดพจนานุกรม",vi:"Đang tải từ điển"},
    dictOpening: {ja:"辞書を読み込み中…",zh:"正在打开词库…",en:"Opening dictionary…",id:"Membuka kamus…",ko:"사전 여는 중…",th:"กำลังเปิดพจนานุกรม…",vi:"Đang mở từ điển…"},
    dictBusy: {ja:"単語に分けています…",zh:"正在分词…",en:"Finding words…",id:"Mencari kata…",ko:"단어 찾는 중…",th:"กำลังแยกคำ…",vi:"Đang tách từ…"},
    dictFailed: {ja:"辞書を読み込めませんでした。読みと音調には影響しません。",zh:"词库加载失败，读音和音调不受影响。",en:"The dictionary could not be loaded. Readings and pitch still work.",id:"Kamus gagal dimuat. Bacaan dan aksen nada tetap berfungsi.",ko:"사전을 불러오지 못했습니다. 읽기와 음조는 그대로 사용할 수 있습니다.",th:"โหลดพจนานุกรมไม่สำเร็จ การอ่านและระดับเสียงยังใช้งานได้",vi:"Không tải được từ điển. Cách đọc và trọng âm vẫn hoạt động."},
    retry: {ja:"再試行",zh:"重试",en:"Try again",id:"Coba lagi",ko:"다시 시도",th:"ลองอีกครั้ง",vi:"Thử lại"},
    dictTitle: {ja:"単語",zh:"词义",en:"Word",id:"Kata",ko:"단어",th:"คำ",vi:"Từ"},
    dictHint: {ja:"文中の語をタップすると、辞書形と意味が表示されます。",zh:"点句子里的词，在这里看原形和释义。",en:"Tap a word in the sentence to see its dictionary form and meaning.",id:"Ketuk kata dalam kalimat untuk melihat bentuk kamus dan artinya.",ko:"문장 속 단어를 누르면 기본형과 뜻이 표시됩니다.",th:"แตะคำในประโยคเพื่อดูรูปพจนานุกรมและความหมาย",vi:"Chạm vào một từ trong câu để xem dạng từ điển và nghĩa."},
    unknown: {ja:"辞書に見つかりませんでした。",zh:"词典里没有这个词。",en:"Not in the dictionary.",id:"Tidak ada di kamus.",ko:"사전에 없는 단어입니다.",th:"ไม่พบในพจนานุกรม",vi:"Không có trong từ điển."},
    inText: {ja:"文中",zh:"句中",en:"In text",id:"Dalam teks",ko:"문장에서",th:"ในประโยค",vi:"Trong câu"},
    partOf: {ja:"表現",zh:"所在表达",en:"Part of",id:"Bagian dari",ko:"표현",th:"ส่วนหนึ่งของ",vi:"Thuộc cụm"},
    moreSenses: {ja:"すべての意味",zh:"全部义项",en:"All senses",id:"Semua arti",ko:"모든 뜻",th:"ความหมายทั้งหมด",vi:"Tất cả nghĩa"},
    otherMatches: {ja:"ほかの候補",zh:"其他候选",en:"Other matches",id:"Kandidat lain",ko:"다른 후보",th:"ตัวเลือกอื่น",vi:"Kết quả khác"},
    dictCredit: {ja:"語義は JMdict より。先頭の語義が文中の意味とは限りません。",zh:"释义来自 JMdict；中文由模型辅助翻译，可能有误。首选义项不一定是句中的意思。",en:"Definitions from JMdict. The first sense is not always the one meant here.",id:"Definisi dari JMdict. Arti pertama belum tentu yang dimaksud di sini.",ko:"뜻풀이는 JMdict에서 가져왔습니다. 첫 번째 뜻이 문장 속 의미와 다를 수 있습니다.",th:"คำจำกัดความจาก JMdict ความหมายแรกอาจไม่ใช่ความหมายในประโยคนี้",vi:"Định nghĩa từ JMdict. Nghĩa đầu tiên chưa chắc là nghĩa trong câu này."},
    close: {ja:"閉じる",zh:"关闭",en:"Close",id:"Tutup",ko:"닫기",th:"ปิด",vi:"Đóng"},
    /* the extension, on the site */
    navExtension: {ja:"ページの日本語も、選ぶだけ",zh:"网页上的日语，选中就能看",en:"Select Japanese on a web page",id:"Pilih teks Jepang di halaman web",ko:"웹페이지에서도 선택만 하면",th:"เลือกภาษาญี่ปุ่นบนหน้าเว็บ",vi:"Chọn tiếng Nhật trên trang web"},
    extHave: {ja:"拡張機能はインストール済みです。日本語を選ぶと、猫が出てきます。",zh:"插件已经装好了。选中一句日语，小猫就会出来。",en:"You have the extension. Select some Japanese and the cat appears.",id:"Ekstensi sudah terpasang. Pilih teks Jepang dan kucingnya akan muncul.",ko:"확장 프로그램이 설치되어 있습니다. 일본어를 선택하면 고양이가 나타납니다.",th:"ติดตั้งส่วนขยายแล้ว เลือกข้อความภาษาญี่ปุ่นแล้วแมวจะปรากฏขึ้น",vi:"Bạn đã cài tiện ích. Hãy chọn một đoạn tiếng Nhật, chú mèo sẽ hiện ra."},
    demoHint: {ja:"ここで試せます。文を選んで、猫をクリック。",zh:"在这里试试：选中一句日语，再点小猫。",en:"Try it here: select a sentence, then click the cat.",id:"Coba di sini: pilih satu kalimat, lalu klik kucingnya.",ko:"여기서 해 보세요. 문장을 선택하고 고양이를 클릭하세요.",th:"ลองที่นี่: เลือกหนึ่งประโยค แล้วคลิกแมว",vi:"Thử ngay tại đây: chọn một câu rồi nhấp vào chú mèo."},
    demoHintTouch: {ja:"ここで試せます。文をタップして、猫をタップ。",zh:"在这里试试：点一句日语，再点小猫。",en:"Try it here: tap a sentence, then tap the cat.",id:"Coba di sini: ketuk satu kalimat, lalu ketuk kucingnya.",ko:"여기서 해 보세요. 문장을 누르고 고양이를 누르세요.",th:"ลองที่นี่: แตะหนึ่งประโยค แล้วแตะแมว",vi:"Thử ngay tại đây: chạm vào một câu rồi chạm vào chú mèo."},
    demoOpen: {ja:"アクセントを見る",zh:"查看音调",en:"Show the pitch accent",id:"Tampilkan aksen nada",ko:"음조 보기",th:"ดูระดับเสียง",vi:"Xem trọng âm"},
    pasteTip: {ja:"ほかのページからコピーしましたか？拡張機能なら、元のページで選ぶだけです。",zh:"从别的网页复制来的？装上插件，在原来的网页上选中就能看。",en:"Copied from another page? With the extension you just select it there.",id:"Disalin dari halaman lain? Dengan ekstensi, cukup pilih teksnya di sana.",ko:"다른 페이지에서 복사하셨나요? 확장 프로그램이 있으면 그 페이지에서 선택만 하면 됩니다.",th:"คัดลอกมาจากหน้าอื่นใช่ไหม ถ้ามีส่วนขยาย แค่เลือกข้อความในหน้านั้นได้เลย",vi:"Sao chép từ trang khác? Với tiện ích, bạn chỉ cần chọn ngay trên trang đó."},
    pasteTipGo: {ja:"試してみる",zh:"试试看",en:"Try it",id:"Coba",ko:"해 보기",th:"ลองดู",vi:"Thử xem"},
    extTitle: {ja:"ページの日本語も、選ぶだけ",zh:"网页上的日语，选中一句就能看音调",en:"Reading a web page? Just select the Japanese",id:"Sedang membaca halaman web? Cukup pilih teks Jepangnya",ko:"웹페이지의 일본어도 선택만 하면 됩니다",th:"อ่านหน้าเว็บอยู่ใช่ไหม แค่เลือกข้อความภาษาญี่ปุ่น",vi:"Đang đọc trang web? Chỉ cần chọn đoạn tiếng Nhật"},
    extText: {ja:"ブラウザ拡張機能を入れると、ページ上の日本語を選んで横の猫アイコンをクリックするだけで、文全体の読み、アクセント、単語の意味がその場で開きます。",zh:"装上浏览器插件，不用复制粘贴：在正在看的网页上选中一句，点旁边的小猫，整句的读音、音调和词义就在旁边打开。",en:"With the browser extension, select Japanese on a page and click the cat icon next to it. The reading, pitch accent and word meanings open right there.",id:"Dengan ekstensi browser, pilih teks Jepang di halaman lalu klik ikon kucing di sampingnya. Bacaan, aksen nada, dan arti kata langsung terbuka di sana.",ko:"브라우저 확장 프로그램을 설치하고 페이지의 일본어를 선택한 뒤 옆의 고양이 아이콘을 클릭하면, 문장 전체의 읽기와 음조, 단어 뜻이 바로 옆에 열립니다.",th:"เมื่อติดตั้งส่วนขยายเบราว์เซอร์แล้ว ให้เลือกข้อความภาษาญี่ปุ่นบนหน้าเว็บแล้วคลิกไอคอนแมวข้างๆ คำอ่าน ระดับเสียง และความหมายของคำจะเปิดขึ้นตรงนั้น",vi:"Cài tiện ích trình duyệt, chọn đoạn tiếng Nhật trên trang rồi nhấp vào biểu tượng con mèo bên cạnh. Cách đọc, trọng âm và nghĩa của từ sẽ mở ra ngay tại đó."},
    extButton: {ja:"Chrome に追加",zh:"添加到 Chrome",en:"Add to Chrome",id:"Tambahkan ke Chrome",ko:"Chrome에 추가",th:"เพิ่มลงใน Chrome",vi:"Thêm vào Chrome"},
    extSend: {ja:"パソコンに送る",zh:"发到电脑上安装",en:"Send to my computer",id:"Kirim ke komputer",ko:"컴퓨터로 보내기",th:"ส่งไปที่คอมพิวเตอร์",vi:"Gửi sang máy tính"},
    extCopy: {ja:"リンクをコピーしてパソコンで開く",zh:"复制链接，到电脑上打开",en:"Copy link to open on a computer",id:"Salin tautan untuk dibuka di komputer",ko:"링크를 복사해 컴퓨터에서 열기",th:"คัดลอกลิงก์ไปเปิดบนคอมพิวเตอร์",vi:"Sao chép liên kết để mở trên máy tính"},
    extCopied: {ja:"コピーしました",zh:"已复制",en:"Copied",id:"Tersalin",ko:"복사했습니다",th:"คัดลอกแล้ว",vi:"Đã sao chép"},
    extNote: {ja:"無料、パソコン版 Chrome 用です。約 80 MB。インストール後は通信せず、選んだテキストは送信されません。",zh:"免费，适用于电脑上的 Chrome。约 80 MB，装好后不联网，选中的文字不会发送出去。",en:"Free, for Chrome on a computer. About 80 MB. Once installed it works offline, and the text you select is never sent.",id:"Gratis, untuk Chrome di komputer. Sekitar 80 MB. Setelah dipasang, ekstensi bekerja offline dan teks yang Anda pilih tidak pernah dikirim.",ko:"무료이며 컴퓨터용 Chrome에서 쓸 수 있습니다. 약 80 MB이고, 설치 후에는 오프라인으로 작동하며 선택한 텍스트는 전송되지 않습니다.",th:"ฟรี สำหรับ Chrome บนคอมพิวเตอร์ ขนาดประมาณ 80 MB หลังติดตั้งแล้วทำงานแบบออฟไลน์ และข้อความที่คุณเลือกจะไม่ถูกส่งออกไป",vi:"Miễn phí, dành cho Chrome trên máy tính. Khoảng 80 MB. Sau khi cài, tiện ích chạy ngoại tuyến và văn bản bạn chọn không bao giờ được gửi đi."},
    /* browser extension */
    cut: {ja:"選択が長いため、最初の1000文字だけを表示しています。",zh:"选中的文字太长，只显示前 1000 个字。",en:"The selection is long: only the first 1,000 characters are shown.",id:"Teks yang dipilih terlalu panjang: hanya 1.000 karakter pertama yang ditampilkan.",ko:"선택한 텍스트가 길어 처음 1,000자만 표시합니다.",th:"ข้อความที่เลือกยาวเกินไป จึงแสดงเฉพาะ 1,000 ตัวอักษรแรก",vi:"Đoạn đã chọn quá dài: chỉ hiển thị 1.000 ký tự đầu tiên."},
    howToTitle: {ja:"開き方",zh:"打开方式",en:"How to open it",id:"Cara membuka",ko:"여는 방법",th:"วิธีเปิด",vi:"Cách mở"},
    howTo: {ja:"日本語を選択して、右クリックメニューかツールバーのボタンから開きます。",zh:"选中日语，然后用右键菜单或工具栏图标打开。",en:"Select Japanese text, then use the right-click menu or the toolbar button.",id:"Pilih teks bahasa Jepang, lalu gunakan menu klik kanan atau tombol di bilah alat.",ko:"일본어를 선택한 뒤 우클릭 메뉴나 도구 모음 버튼으로 엽니다.",th:"เลือกข้อความภาษาญี่ปุ่น แล้วใช้เมนูคลิกขวาหรือปุ่มบนแถบเครื่องมือ",vi:"Chọn văn bản tiếng Nhật, rồi dùng menu chuột phải hoặc nút trên thanh công cụ."},
    howToKey: {ja:"日本語を選択して、右クリックメニュー、{key}、ツールバーのボタンのどれかで開きます。",zh:"选中日语，然后用右键菜单、{key} 或工具栏图标打开。",en:"Select Japanese text, then use the right-click menu, {key} or the toolbar button.",id:"Pilih teks bahasa Jepang, lalu gunakan menu klik kanan, {key}, atau tombol di bilah alat.",ko:"일본어를 선택한 뒤 우클릭 메뉴, {key}, 도구 모음 버튼 중 하나로 엽니다.",th:"เลือกข้อความภาษาญี่ปุ่น แล้วใช้เมนูคลิกขวา, {key} หรือปุ่มบนแถบเครื่องมือ",vi:"Chọn văn bản tiếng Nhật, rồi dùng menu chuột phải, {key} hoặc nút trên thanh công cụ."},
    icon: {ja:"選択した日本語の横にアイコンを表示",zh:"选中日语后，在旁边显示图标",en:"Show an icon next to selected Japanese",id:"Tampilkan ikon di samping teks Jepang yang dipilih",ko:"선택한 일본어 옆에 아이콘 표시",th:"แสดงไอคอนข้างข้อความภาษาญี่ปุ่นที่เลือก",vi:"Hiện biểu tượng cạnh văn bản tiếng Nhật đã chọn"},
    iconNote: {ja:"アイコンをクリックすると開きます。選択した文字は端末の外に送信されません。",zh:"点图标就能打开。选中的文字不会发送到设备之外。",en:"Click the icon to open the panel. Selected text never leaves your device.",id:"Klik ikon untuk membuka panel. Teks yang dipilih tidak pernah keluar dari perangkat Anda.",ko:"아이콘을 클릭하면 열립니다. 선택한 텍스트는 기기 밖으로 전송되지 않습니다.",th:"คลิกไอคอนเพื่อเปิด ข้อความที่เลือกจะไม่ถูกส่งออกจากอุปกรณ์ของคุณ",vi:"Nhấp vào biểu tượng để mở. Văn bản bạn chọn không bao giờ rời khỏi thiết bị."},
    history: {ja:"履歴",zh:"历史记录",en:"History",id:"Riwayat",ko:"기록",th:"ประวัติ",vi:"Lịch sử"},
    historyEmpty: {ja:"調べた文がここに残ります。ページ上の日本語を選択して、試してみてください。",zh:"查过的句子会留在这里。在网页上选中一句日语试试。",en:"Sentences you look up are kept here. Select some Japanese on a page to start.",id:"Kalimat yang Anda cari disimpan di sini. Pilih teks bahasa Jepang di sebuah halaman untuk memulai.",ko:"찾아본 문장이 여기에 남습니다. 페이지에서 일본어를 선택해 보세요.",th:"ประโยคที่คุณค้นจะเก็บไว้ที่นี่ ลองเลือกข้อความภาษาญี่ปุ่นในหน้าเว็บ",vi:"Các câu bạn tra được lưu ở đây. Hãy chọn một câu tiếng Nhật trên trang web để bắt đầu."},
    keepNote: {ja:"選択した文と入力した文を、この端末にだけ残します。",zh:"保留选中和输入过的句子，只存在本机。",en:"Keeps the sentences you select or type, on this device only.",id:"Menyimpan kalimat yang Anda pilih atau ketik, hanya di perangkat ini.",ko:"선택하거나 입력한 문장을 이 기기에만 저장합니다.",th:"เก็บประโยคที่คุณเลือกหรือพิมพ์ไว้ในอุปกรณ์นี้เท่านั้น",vi:"Lưu các câu bạn chọn hoặc nhập, chỉ trên thiết bị này."},
    copyAll: {ja:"すべてコピー",zh:"全部复制",en:"Copy all",id:"Salin semua",ko:"모두 복사",th:"คัดลอกทั้งหมด",vi:"Sao chép tất cả"},
    copied: {ja:"コピーしました",zh:"已复制",en:"Copied",id:"Tersalin",ko:"복사됨",th:"คัดลอกแล้ว",vi:"Đã sao chép"},
    saveTxt: {ja:"書き出す (.txt)",zh:"导出 (.txt)",en:"Export (.txt)",id:"Ekspor (.txt)",ko:"내보내기 (.txt)",th:"ส่งออก (.txt)",vi:"Xuất (.txt)"},
    clearAll: {ja:"すべて削除",zh:"全部删除",en:"Delete all",id:"Hapus semua",ko:"모두 삭제",th:"ลบทั้งหมด",vi:"Xóa tất cả"},
    clearAsk: {ja:"履歴をすべて削除しますか？元に戻せません。",zh:"要删除全部历史记录吗？删除后无法恢复。",en:"Delete the whole history? This cannot be undone.",id:"Hapus seluruh riwayat? Tindakan ini tidak dapat dibatalkan.",ko:"기록을 모두 삭제할까요? 되돌릴 수 없습니다.",th:"ลบประวัติทั้งหมดหรือไม่ การลบนี้ย้อนกลับไม่ได้",vi:"Xóa toàn bộ lịch sử? Không thể hoàn tác."},
    remove: {ja:"削除",zh:"删除",en:"Delete",id:"Hapus",ko:"삭제",th:"ลบ",vi:"Xóa"},
    settings: {ja:"設定",zh:"设置",en:"Settings",id:"Pengaturan",ko:"설정",th:"การตั้งค่า",vi:"Cài đặt"},
    about: {ja:"読みと音調について",zh:"关于读音和音调",en:"About readings and pitch",id:"Tentang bacaan dan nada",ko:"읽기와 음조에 대해",th:"เกี่ยวกับการอ่านและระดับเสียง",vi:"Về cách đọc và trọng âm"},
    sources: {ja:"データの出典とライセンス",zh:"数据来源与许可",en:"Sources & licenses",id:"Sumber & lisensi",ko:"출처 및 라이선스",th:"แหล่งข้อมูลและสัญญาอนุญาต",vi:"Nguồn & giấy phép"}
  };
  var lang = "zh";
  try {
    lang = localStorage.getItem("pitchlab-lang") || "";
    if (!D.title[lang]) {
      var nav = (navigator.language || "zh").slice(0, 2).toLowerCase();
      lang = D.title[nav] ? nav : "en";
    }
  } catch (e) { lang = "zh"; }
  function t(key) {
    var e = D[key];
    return e ? (e[lang] || e.en || key) : key;
  }
  function apply() {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : lang;
    document.title = t(document.documentElement.getAttribute("data-i18n-title") || "title");
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      el.textContent = t(el.getAttribute("data-i18n"));
    });
    var f2 = document.getElementById("footer2");
    if (f2) f2.innerHTML = t("footer2").replace("{mecari}",
      '<a href="https://github.com/google/mecari">Mecari</a>');
    document.querySelectorAll("[data-i18n-label]").forEach(function (el) {
      el.setAttribute("aria-label", t(el.getAttribute("data-i18n-label")));
    });
    var pick = document.getElementById("lang");
    if (pick) pick.value = lang;
  }
  function setLang(l) {
    if (!D.title[l]) return;
    lang = l;
    try { localStorage.setItem("pitchlab-lang", l); } catch (e) {}
    apply();
    document.dispatchEvent(new CustomEvent("pitchlab-lang"));
  }
  document.addEventListener("DOMContentLoaded", function () {
    var pick = document.getElementById("lang");
    if (pick) {
      LANGS.forEach(function (pair) {
        var o = document.createElement("option");
        o.value = pair[0];
        o.textContent = pair[1];
        pick.appendChild(o);
      });
      pick.addEventListener("change", function () { setLang(pick.value); });
    }
    apply();
  });
  return { t: t, setLang: setLang, get lang() { return lang; } };
})();
