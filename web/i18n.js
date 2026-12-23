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
    footer1: {ja:"音調はモデルの予測で、正解ではありません。文全体の音調が完全に一致する率は約74%で、間違うこともあります。聞き取りと合わせて判断してください。",zh:"音调为模型预测，不是标准答案：整句音调完全匹配率约 74%，个别句子可能标错，请结合听力判断。",en:"Pitch accent is a model prediction, not ground truth: whole-sentence pitch matches exactly about 74% of the time, so some sentences may be marked wrong. Judge together with listening.",id:"Aksen nada adalah prediksi model, bukan jawaban pasti: kecocokan nada satu kalimat penuh sekitar 74%, jadi sebagian kalimat bisa salah. Nilai bersama dengan mendengarkan.",ko:"음조는 모델의 예측이며 정답이 아닙니다. 문장 전체 음조가 완전히 일치하는 비율은 약 74%로, 일부 문장은 틀릴 수 있습니다. 듣기와 함께 판단하세요.",th:"ระดับเสียงเป็นการทำนายของโมเดล ไม่ใช่คำตอบที่ถูกต้องแน่นอน ความตรงกันของทั้งประโยคอยู่ที่ประมาณ 74% บางประโยคอาจผิด โปรดใช้ร่วมกับการฟัง",vi:"Trọng âm là dự đoán của mô hình, không phải đáp án chuẩn: độ khớp trọng âm toàn câu khoảng 74%, một số câu có thể sai. Hãy kết hợp với nghe để phán đoán."},
    footer2: {ja:"Powered by {mecari} (Apache License 2.0) — 日本語の読みと音調の予測エンジン。Google の公式製品ではありません。初回は約31MB（エンジン＋モデル）をダウンロードし、以降はブラウザキャッシュを使います。「実際の発音」への切替で約25MB追加されます。",zh:"Powered by {mecari} (Apache License 2.0) — 日语读音与音调预测引擎。非 Google 官方产品。首次加载需下载约 31MB（引擎 + 模型），之后走浏览器缓存；切换「实际发音」会再下载约 25MB。",en:"Powered by {mecari} (Apache License 2.0), a Japanese reading and pitch-accent predictor. Not an official Google product. First load downloads about 31 MB (engine + model), then uses the browser cache; switching to \"Actual pronunciation\" downloads about 25 MB more.",id:"Powered by {mecari} (Apache License 2.0), prediktor bacaan dan aksen nada bahasa Jepang. Bukan produk resmi Google. Muat pertama mengunduh sekitar 31 MB (mesin + model), lalu memakai cache browser; beralih ke \"Pelafalan sebenarnya\" mengunduh sekitar 25 MB lagi.",ko:"Powered by {mecari} (Apache License 2.0) — 일본어 읽기와 음조 예측 엔진. Google 공식 제품이 아닙니다. 처음 로딩 시 약 31MB(엔진+모델)를 다운로드하고 이후에는 브라우저 캐시를 사용합니다. \"실제 발음\"으로 전환하면 약 25MB가 추가됩니다.",th:"Powered by {mecari} (Apache License 2.0) เอนจินทำนายการอ่านและระดับเสียงภาษาญี่ปุ่น ไม่ใช่ผลิตภัณฑ์ทางการของ Google โหลดครั้งแรกดาวน์โหลดประมาณ 31 MB (เอนจิน+โมเดล) จากนั้นใช้แคชเบราว์เซอร์ การสลับไป \"การออกเสียงจริง\" จะดาวน์โหลดเพิ่มประมาณ 25 MB",vi:"Powered by {mecari} (Apache License 2.0), bộ máy dự đoán cách đọc và trọng âm tiếng Nhật. Không phải sản phẩm chính thức của Google. Lần đầu tải khoảng 31 MB (bộ máy + mô hình), sau đó dùng bộ nhớ đệm trình duyệt; chuyển sang \"Phát âm thực tế\" sẽ tải thêm khoảng 25 MB."},
    downloading: {ja:"ダウンロード中",zh:"下载",en:"Downloading",id:"Mengunduh",ko:"다운로드 중",th:"กำลังดาวน์โหลด",vi:"Đang tải"},
    fromCache: {ja:"キャッシュから読み込み中",zh:"从缓存加载",en:"Loading from cache",id:"Memuat dari cache",ko:"캐시에서 로딩 중",th:"กำลังโหลดจากแคช",vi:"Đang tải từ bộ nhớ đệm"},
    downloadFailed: {ja:"ダウンロード失敗",zh:"下载失败",en:"download failed",id:"gagal diunduh",ko:"다운로드 실패",th:"ดาวน์โหลดไม่สำเร็จ",vi:"tải thất bại"},
    loadAlignerFailed: {ja:"整列モデルの読み込み失敗",zh:"加载对齐模型失败",en:"failed to load aligner model",id:"gagal memuat model penyelarasan",ko:"정렬 모델 로딩 실패",th:"โหลดโมเดลจัดแนวไม่สำเร็จ",vi:"tải mô hình căn chỉnh thất bại"},
    decompressFailed: {ja:"解凍失敗",zh:"解压失败",en:"decompression failed",id:"gagal dekompresi",ko:"압축 해제 실패",th:"แตกไฟล์ไม่สำเร็จ",vi:"giải nén thất bại"},
    initializing: {ja:"初期化中",zh:"正在初始化",en:"Initializing",id:"Menginisialisasi",ko:"초기화 중",th:"กำลังเริ่มต้น",vi:"Đang khởi tạo"},
    initFailed: {ja:"初期化失敗",zh:"初始化失败",en:"initialization failed",id:"gagal inisialisasi",ko:"초기화 실패",th:"เริ่มต้นไม่สำเร็จ",vi:"khởi tạo thất bại"},
    analyzeFailed: {ja:"解析失敗",zh:"分析失败",en:"Analysis failed",id:"Analisis gagal",ko:"분석 실패",th:"วิเคราะห์ไม่สำเร็จ",vi:"Phân tích thất bại"},
    ready: {ja:"準備完了",zh:"就绪",en:"Ready",id:"Siap",ko:"준비 완료",th:"พร้อม",vi:"Sẵn sàng"},
    localRun: {ja:"ローカル実行",zh:"本地运行",en:"runs locally",id:"berjalan lokal",ko:"로컬 실행",th:"ทำงานในเครื่อง",vi:"chạy cục bộ"},
    loadingEngine: {ja:"Mecari エンジンを読み込み中（約4MB）…",zh:"正在加载 Mecari 引擎（约 4MB）…",en:"Loading the Mecari engine (~4 MB)…",id:"Memuat mesin Mecari (~4 MB)…",ko:"Mecari 엔진 로딩 중(약 4MB)…",th:"กำลังโหลดเอนจิน Mecari (~4 MB)…",vi:"Đang tải bộ máy Mecari (~4 MB)…"},
    loadFailed: {ja:"読み込み失敗",zh:"加载失败",en:"Loading failed",id:"Gagal memuat",ko:"로딩 실패",th:"โหลดไม่สำเร็จ",vi:"Tải thất bại"},
    networkHint: {ja:"google.github.io に接続できるか確認して、ページを再読み込みしてください。",zh:"请确认网络可达 google.github.io 后刷新页面。",en:"Please check that google.github.io is reachable, then reload the page.",id:"Periksa apakah google.github.io dapat dijangkau, lalu muat ulang halaman.",ko:"google.github.io에 접속할 수 있는지 확인한 뒤 페이지를 새로고침하세요.",th:"โปรดตรวจสอบว่าเข้าถึง google.github.io ได้ แล้วโหลดหน้าใหม่",vi:"Vui lòng kiểm tra kết nối tới google.github.io rồi tải lại trang."},
    modelReadings: {ja:"ふりがなモデル",zh:"振假名模型",en:"Furigana model",id:"Model furigana",ko:"후리가나 모델",th:"โมเดลฟุริงานะ",vi:"Mô hình furigana"},
    modelProns: {ja:"発音モデル",zh:"实际发音模型",en:"Pronunciation model",id:"Model pelafalan",ko:"발음 모델",th:"โมเดลการออกเสียง",vi:"Mô hình phát âm"},
    modelAligner: {ja:"整列モデル",zh:"对齐模型",en:"Aligner model",id:"Model penyelarasan",ko:"정렬 모델",th:"โมเดลจัดแนว",vi:"Mô hình căn chỉnh"},
    emptyInput: {ja:"日本語を入力すると、ここにふりがなと音調が表示されます。",zh:"输入日语后，这里会显示振假名和音调。",en:"Type Japanese and furigana with pitch accent will appear here.",id:"Ketik bahasa Jepang dan furigana beserta aksen nada akan muncul di sini.",ko:"일본어를 입력하면 여기에 후리가나와 음조가 표시됩니다.",th:"พิมพ์ภาษาญี่ปุ่นแล้วฟุริงานะพร้อมระดับเสียงจะแสดงที่นี่",vi:"Nhập tiếng Nhật, furigana và trọng âm sẽ hiện ở đây."},
    outOfMemory: {ja:"メモリ不足",zh:"内存不足",en:"Out of memory",id:"Memori tidak cukup",ko:"메모리 부족",th:"หน่วยความจำไม่พอ",vi:"Hết bộ nhớ"},
    speak: {ja:"読み上げ",zh:"朗读",en:"Read aloud",id:"Bacakan",ko:"읽어 주기",th:"อ่านออกเสียง",vi:"Đọc to"},
    stop: {ja:"停止",zh:"停止",en:"Stop",id:"Berhenti",ko:"정지",th:"หยุด",vi:"Dừng"},
    ttsNote: {ja:"読み上げはブラウザ内蔵の音声を使うため、上の表示と読みが違うことがあります。",zh:"朗读使用浏览器自带语音，读法可能与上方标注不同。",en:"Read-aloud uses your browser's built-in voice, so its reading may differ from the annotation above.",id:"Fitur bacakan memakai suara bawaan browser, jadi bacaannya bisa berbeda dari anotasi di atas.",ko:"읽어 주기는 브라우저 내장 음성을 사용하므로 위의 표시와 읽기가 다를 수 있습니다.",th:"การอ่านออกเสียงใช้เสียงในตัวของเบราว์เซอร์ จึงอาจอ่านต่างจากคำอธิบายด้านบน",vi:"Tính năng đọc to dùng giọng có sẵn của trình duyệt nên cách đọc có thể khác chú thích ở trên."},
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
    document.title = t("title");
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
