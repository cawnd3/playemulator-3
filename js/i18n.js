/* ============================================================
   i18n.js — lightweight UI translations for PlayEmulator 3
   ============================================================ */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'pe3.language';
  var languages = [
    { code: 'en', name: 'English' },
    { code: 'ru', name: 'Русский' },
    { code: 'de', name: 'Deutsch' },
    { code: 'fr', name: 'Français' },
    { code: 'es', name: 'Español' },
    { code: 'it', name: 'Italiano' },
    { code: 'pt', name: 'Português' },
    { code: 'tr', name: 'Türkçe' },
    { code: 'pl', name: 'Polski' },
    { code: 'nl', name: 'Nederlands' },
    { code: 'uk', name: 'Українська' },
    { code: 'ja', name: '日本語' },
    { code: 'zh', name: '简体中文' },
    { code: 'ko', name: '한국어' }
  ];

  var en = {
    'Users':'Users','Settings':'Settings','Photo':'Photo','Music':'Music','Video':'Video','Game':'Game','Network':'Network','Friends':'Friends',
    'Turn Off System':'Turn Off System','User 1':'User 1','Create New User':'Create New User','Signed in · Trophy Level 24':'Signed in · Trophy Level 24','Add a local user profile':'Add a local user profile',
    'System Update':'System Update','Theme Settings':'Theme Settings','Date and Time Settings':'Date and Time Settings','Display Settings':'Display Settings','Sound Settings':'Sound Settings','Network Settings':'Network Settings','System Information':'System Information','Language':'Language','Interface language':'Interface language','Choose interface language':'Choose interface language',
    'Check for the latest system software':'Check for the latest system software','Wave colour, brightness and sparkles':'Wave colour, brightness and sparkles','Set clock format and time zone':'Set clock format and time zone','Video output and HUD scaling':'Video output and HUD scaling','System key tone and volume':'System key tone and volume','Test your internet connection':'Test your internet connection','Version, network addresses and storage':'Version, network addresses and storage',
    'Photo Gallery':'Photo Gallery','Search by Date':'Search by Date','USB Device':'USB Device','Local Photos':'Local Photos','Local Music':'Local Music','Local Videos':'Local Videos','Steam Library':'Steam Library',
    '12 photos · PlayEmulator 3 Memory':'12 photos · PlayEmulator 3 Memory','Find photos by shooting date':'Find photos by shooting date','No storage device connected':'No storage device connected','Local library':'Local library','installed game(s)':'installed game(s)','Steam not detected':'Steam not detected',
    'Playlists':'Playlists','Search':'Search','Sample Synth Tracks':'Sample Synth Tracks','4 playlists · 86 tracks':'4 playlists · 86 tracks','Search your music library':'Search your music library','Ambient generator · 3 loops':'Ambient generator · 3 loops',
    'BD Data Utility':'BD Data Utility','Video Editor':'Video Editor','Media Server':'Media Server','1 title · 48.2 GB':'1 title · 48.2 GB','Create and export video projects':'Create and export video projects','DLNA server is available':'DLNA server is available',
    'Game Data Utility':'Game Data Utility','Saved Data Utility (PlayEmulator 3)':'Saved Data Utility (PlayEmulator 3)','Trophy Collection':'Trophy Collection','PlayEmulator 3 Store':'PlayEmulator 3 Store','7 items · 214 GB':'7 items · 214 GB','9 save files':'9 save files','Level 24 · 38.7% complete':'Level 24 · 38.7% complete','Browse downloads and demos':'Browse downloads and demos',
    'Internet Browser':'Internet Browser','Remote Play':'Remote Play','Online Instruction Manuals':'Online Instruction Manuals','Browse the web in the PlayEmulator 3 frame':'Browse the web in the PlayEmulator 3 frame','Connect to a PlayEmulator 3 system':'Connect to a PlayEmulator 3 system',
    "Sign In / Account Management":"Sign In / Account Management","What's New":"What's New","PlayEmulator 3 Home":"PlayEmulator 3 Home","Not signed in":"Not signed in","Account":"Account","3 new events":"3 new events","Enter the virtual community":"Enter the virtual community",
    'Block List':'Block List','Add a Friend':'Add a Friend','Players Met':'Players Met','Message Box':'Message Box','Online Friends':'Online Friends','0 blocked players':'0 blocked players','Search by PE online ID':'Search by PE online ID','Recently played with 4 users':'Recently played with 4 users','2 unread messages':'2 unread messages','3 friends online':'3 friends online',
    'Close':'Close','OK':'OK','Cancel':'Cancel','On':'On','Off':'Off','Theme':'Theme','Brightness':'Brightness','System':'System','Sparkles':'Sparkles','24-Hour Clock':'24-Hour Clock','Key Tone':'Key Tone','Clock Format':'Clock Format','12-hour':'12-hour','24-hour':'24-hour','Current time:':'Current time:','HUD Resolution Simulation':'HUD Resolution Simulation','Simulates UI density for 1080p / 1440p / 4K displays.':'Simulates UI density for 1080p / 1440p / 4K displays.',
    'Original (Auto)':'Original (Auto)','Classic Black':'Classic Black',
    'Custom background':'Custom background','Custom Background':'Custom Background','Choose image…':'Choose image…','Custom image loaded':'Custom image loaded','Remove custom background':'Remove custom background','Wave, glow and sparkles stay on top of your image.':'Wave, glow and sparkles stay on top of your image.','Could not load the selected image.':'Could not load the selected image.',
    'New Year 2027 · Golden Fireworks':'New Year 2027 · Golden Fireworks','New Year 2027 · Frost Aurora':'New Year 2027 · Frost Aurora','New Year 2027 · Crimson Gold':'New Year 2027 · Crimson Gold',
    'New Year countdown label':'NEW YEAR {year} IN','days short':'d','New Year countdown':'New Year countdown',
    '+ Add Folder':'+ Add Folder','Refresh':'Refresh','Slide Show':'Slide Show','Open Folder':'Open Folder','Play':'Play','System App':'System App','Launch':'Launch','Store Page':'Store Page','Open Steam':'Open Steam','Download Steam':'Download Steam','Open in System App':'Open in System App','Previous':'Previous','Next':'Next','photo(s)':'photo(s)','video(s)':'video(s)','track(s)':'track(s)','item(s)':'item(s)',
    'No photos found':'No photos found','No videos found':'No videos found','No tracks found':'No tracks found','Add a folder with your photos to see it here.':'Add a folder with your photos to see it here.','Add a folder with your videos to see it here.':'Add a folder with your videos to see it here.','Add a folder with your music to see it here.':'Add a folder with your music to see it here.',
    'Library Updated':'Library Updated','Refresh Failed':'Refresh Failed','Unable to scan folders':'Unable to scan folders','Folder Added':'Folder Added','Launching Steam Game':'Launching Steam Game','Launch Failed':'Launch Failed','Steam did not respond':'Steam did not respond','Open in System Player':'Open in System Player','uses an unsupported codec in this player.':'uses an unsupported codec in this player.','Playable demo':'Playable demo','game(s) found':'game(s) found',
    'Steam is not installed':'Steam is not installed','Install Steam or add your library folder, then press Refresh.':'Install Steam or add your library folder, then press Refresh.','No installed games found':'No installed games found',
    'Checking...':'Checking...','Downloading...':'Downloading...','Installing...':'Installing...','Download and install':'Download and install','Later':'Later','Retry':'Retry','Check again':'Check again','Update available':'Update available','Update unavailable':'Update unavailable','Checking for updates...':'Checking for updates...','The update could not be checked.':'The update could not be checked.','Current version':'Current version','Your system is up to date.':'Your system is up to date.','Preparing update...':'Preparing update...','Downloading update...':'Downloading update...','Do not close PlayEmulator 3.':'Do not close PlayEmulator 3.','Download complete.':'Download complete.','Installing update...':'Installing update...','The application will close to finish the update.':'The application will close to finish the update.','Update installed.':'Update installed.','PlayEmulator 3 will restart automatically.':'PlayEmulator 3 will restart automatically.','The update could not be downloaded.':'The update could not be downloaded.','The update could not be installed.':'The update could not be installed.',
    'Перед входом в раздел «Игры»':'Before entering Games','PlayEmulator 3 показывает игры из вашей библиотеки Steam и локальные игры, которые вы добавили сами. Оболочка не содержит и не взламывает игры.':'PlayEmulator 3 shows games from your Steam library and local games you added yourself. The shell does not include or crack games.','Скачайте и установите Steam с официального сайта':'Download and install Steam from the official website','Создайте новый аккаунт или войдите в уже существующий.':'Create a new account or sign in to an existing one.','Купите или бесплатно добавьте игру в библиотеку и установите её.':'Buy or add a free game to your library and install it.','После этого игра появится здесь, а её обложка будет взята из Steam.':'After that, the game will appear here and its cover will be taken from Steam.','Игры не из Steam можно добавить вручную через пункт «Add Local Game» — выберите исполняемый файл установленной игры.':'Games outside Steam can be added manually with Add Local Game — choose an installed game executable.','Я понял(а)':'I understand','Я понял(а), больше не показывать':"I understand, don't show again",'Steam notice':'Steam notice'
  };

  // For brevity, create dictionaries by cloning English and overriding key strings.
  function makeDict(overrides) { var d = {}; for (var k in en) d[k] = en[k]; for (var o in overrides) d[o] = overrides[o]; return d; }

  var dict = {
    en: en,
    ru: makeDict({
      'Users':'Пользователи','Settings':'Настройки','Photo':'Фото','Music':'Музыка','Video':'Видео','Game':'Игры','Network':'Сеть','Friends':'Друзья',
      'Turn Off System':'Выключить систему','User 1':'Пользователь 1','Create New User':'Создать пользователя','Signed in · Trophy Level 24':'Вход выполнен · Уровень трофеев 24','Add a local user profile':'Добавить локальный профиль',
      'System Update':'Обновление системы','Theme Settings':'Настройки темы','Date and Time Settings':'Дата и время','Display Settings':'Настройки экрана','Sound Settings':'Настройки звука','Network Settings':'Настройки сети','System Information':'Информация о системе','Language':'Язык','Interface language':'Язык интерфейса','Choose interface language':'Выберите язык интерфейса',
      'Check for the latest system software':'Проверить обновления системного ПО','Wave colour, brightness and sparkles':'Цвет волны, яркость и блёстки','Set clock format and time zone':'Формат часов и часовой пояс','Video output and HUD scaling':'Вывод видео и масштаб интерфейса','System key tone and volume':'Системные звуки и громкость','Test your internet connection':'Проверить подключение к интернету','Version, network addresses and storage':'Версия, сетевые адреса и хранилище',
      'Photo Gallery':'Фотогалерея','Search by Date':'Поиск по дате','USB Device':'USB-устройство','Local Photos':'Локальные фото','Local Music':'Локальная музыка','Local Videos':'Локальные видео','Steam Library':'Библиотека Steam',
      '12 photos · PlayEmulator 3 Memory':'12 фото · Память PlayEmulator 3','Find photos by shooting date':'Найти фото по дате съёмки','No storage device connected':'Устройство хранения не подключено','Local library':'Локальная библиотека','installed game(s)':'установленных игр','Steam not detected':'Steam не найден',
      'Playlists':'Плейлисты','Search':'Поиск','Sample Synth Tracks':'Синтезированные треки','4 playlists · 86 tracks':'4 плейлиста · 86 треков','Search your music library':'Поиск по музыкальной библиотеке','Ambient generator · 3 loops':'Эмбиент-генератор · 3 цикла',
      'BD Data Utility':'Данные Blu-ray','Video Editor':'Видеоредактор','Media Server':'Медиа-сервер','1 title · 48.2 GB':'1 элемент · 48,2 ГБ','Create and export video projects':'Создание и экспорт видеопроектов','DLNA server is available':'DLNA-сервер доступен',
      'Game Data Utility':'Данные игр','Saved Data Utility (PlayEmulator 3)':'Сохранения (PlayEmulator 3)','Trophy Collection':'Коллекция трофеев','PlayEmulator 3 Store':'Магазин PlayEmulator 3','7 items · 214 GB':'7 элементов · 214 ГБ','9 save files':'9 сохранений','Level 24 · 38.7% complete':'Уровень 24 · 38,7% завершено','Browse downloads and demos':'Загрузки и демо',
      'Internet Browser':'Интернет-браузер','Remote Play':'Удалённая игра','Online Instruction Manuals':'Онлайн-руководства','Browse the web in the PlayEmulator 3 frame':'Просмотр веб-страниц в оболочке PlayEmulator 3','Connect to a PlayEmulator 3 system':'Подключиться к системе PlayEmulator 3',
      "Sign In / Account Management":"Вход / Управление аккаунтом","What's New":"Что нового","PlayEmulator 3 Home":"PlayEmulator 3 Home","Not signed in":"Не выполнен вход","Account":"Аккаунт","3 new events":"3 новых события","Enter the virtual community":"Войти в виртуальное сообщество",
      'Block List':'Список блокировки','Add a Friend':'Добавить друга','Players Met':'Недавние игроки','Message Box':'Сообщения','Online Friends':'Друзья онлайн','0 blocked players':'0 заблокированных игроков','Search by PE online ID':'Поиск по PE ID','Recently played with 4 users':'Недавно играли с 4 пользователями','2 unread messages':'2 непрочитанных сообщения','3 friends online':'3 друга онлайн',
      'Close':'Закрыть','OK':'ОК','Cancel':'Отмена','On':'Вкл','Off':'Выкл','Theme':'Тема','Brightness':'Яркость','System':'Система','Sparkles':'Блёстки','24-Hour Clock':'24-часовой формат','Key Tone':'Звук клавиш','Clock Format':'Формат времени','12-hour':'12-часовой','24-hour':'24-часовой','Current time:':'Текущее время:','HUD Resolution Simulation':'Симуляция разрешения интерфейса','Simulates UI density for 1080p / 1440p / 4K displays.':'Имитирует плотность интерфейса для 1080p / 1440p / 4K.',
      'Original (Auto)':'Оригинал (авто)','Classic Black':'Классический чёрный',
      'Custom background':'Свой задний фон','Custom Background':'Свой задний фон','Choose image…':'Выбрать изображение…','Custom image loaded':'Своё изображение загружено','Remove custom background':'Удалить свой задний фон','Wave, glow and sparkles stay on top of your image.':'Волна, свечение и блёстки остаются поверх вашего изображения.','Could not load the selected image.':'Не удалось загрузить выбранное изображение.',
      'New Year 2027 · Golden Fireworks':'Новый год 2027 · Золотой фейерверк','New Year 2027 · Frost Aurora':'Новый год 2027 · Морозное сияние','New Year 2027 · Crimson Gold':'Новый год 2027 · Красное золото',
      'New Year countdown label':'ДО НОВОГО {year} ГОДА','days short':'д','New Year countdown':'Обратный отсчёт до Нового года',
      '+ Add Folder':'+ Добавить папку','Refresh':'Обновить','Slide Show':'Слайд-шоу','Open Folder':'Открыть папку','Play':'Воспроизвести','System App':'Системное приложение','Launch':'Запустить','Store Page':'Страница в магазине','Open Steam':'Открыть Steam','Download Steam':'Скачать Steam','Open in System App':'Открыть в системном приложении','Previous':'Назад','Next':'Далее','photo(s)':'фото','video(s)':'видео','track(s)':'треков','item(s)':'элементов',
      'No photos found':'Фото не найдены','No videos found':'Видео не найдены','No tracks found':'Треки не найдены','Add a folder with your photos to see it here.':'Добавьте папку с фото, чтобы увидеть их здесь.','Add a folder with your videos to see it here.':'Добавьте папку с видео, чтобы увидеть их здесь.','Add a folder with your music to see it here.':'Добавьте папку с музыкой, чтобы увидеть её здесь.',
      'Library Updated':'Библиотека обновлена','Refresh Failed':'Ошибка обновления','Unable to scan folders':'Не удалось просканировать папки','Folder Added':'Папка добавлена','Launching Steam Game':'Запуск игры Steam','Launch Failed':'Ошибка запуска','Steam did not respond':'Steam не ответил','Open in System Player':'Открыть в системном плеере','uses an unsupported codec in this player.':'использует неподдерживаемый кодек в этом плеере.','Playable demo':'Игровая демо','game(s) found':'игр найдено',
      'Steam is not installed':'Steam не установлен','Install Steam or add your library folder, then press Refresh.':'Установите Steam или добавьте папку библиотеки, затем нажмите «Обновить».','No installed games found':'Установленные игры не найдены',
      'Checking...':'Проверка...','Downloading...':'Загрузка...','Installing...':'Установка...','Download and install':'Скачать и установить','Later':'Позже','Retry':'Повторить','Check again':'Проверить снова','Update available':'Доступно обновление','Update unavailable':'Обновление недоступно','Checking for updates...':'Проверка обновлений...','The update could not be checked.':'Не удалось проверить обновления.','Current version':'Текущая версия','Your system is up to date.':'У вас установлена актуальная версия.','Preparing update...':'Подготовка обновления...','Downloading update...':'Скачивание обновления...','Do not close PlayEmulator 3.':'Не закрывайте PlayEmulator 3.','Download complete.':'Загрузка завершена.','Installing update...':'Установка обновления...','The application will close to finish the update.':'Приложение закроется, чтобы завершить обновление.','Update installed.':'Обновление установлено.','PlayEmulator 3 will restart automatically.':'PlayEmulator 3 перезапустится автоматически.','The update could not be downloaded.':'Не удалось скачать обновление.','The update could not be installed.':'Не удалось установить обновление.',
      'Перед входом в раздел «Игры»':'Перед входом в раздел «Игры»','PlayEmulator 3 показывает игры из вашей библиотеки Steam и локальные игры, которые вы добавили сами. Оболочка не содержит и не взламывает игры.':'PlayEmulator 3 показывает игры из вашей библиотеки Steam и локальные игры, которые вы добавили сами. Оболочка не содержит и не взламывает игры.','Скачайте и установите Steam с официального сайта':'Скачайте и установите Steam с официального сайта','Создайте новый аккаунт или войдите в уже существующий.':'Создайте новый аккаунт или войдите в уже существующий.','Купите или бесплатно добавьте игру в библиотеку и установите её.':'Купите или бесплатно добавьте игру в библиотеку и установите её.','После этого игра появится здесь, а её обложка будет взята из Steam.':'После этого игра появится здесь, а её обложка будет взята из Steam.','Игры не из Steam можно добавить вручную через пункт «Add Local Game» — выберите исполняемый файл установленной игры.':'Игры не из Steam можно добавить вручную через пункт «Add Local Game» — выберите исполняемый файл установленной игры.','Я понял(а)':'Я понял(а)','Я понял(а), больше не показывать':'Я понял(а), больше не показывать','Steam notice':'Уведомление Steam'
    })
  };

  // Minimal overrides for other popular languages; missing keys fall back to English.
  dict.de = makeDict({'Users':'Benutzer','Settings':'Einstellungen','Photo':'Foto','Music':'Musik','Video':'Video','Game':'Spiele','Network':'Netzwerk','Friends':'Freunde','Language':'Sprache','Choose interface language':'Sprache wählen','Close':'Schließen','Cancel':'Abbrechen','Refresh':'Aktualisieren','Open Steam':'Steam öffnen','Download Steam':'Steam herunterladen','Launch':'Starten','Store Page':'Store-Seite','Steam Library':'Steam-Bibliothek','Local Photos':'Lokale Fotos','Local Videos':'Lokale Videos','Local Music':'Lokale Musik','I understand':'Ich verstehe','Перед входом в раздел «Игры»':'Vor dem Öffnen von Spiele','Я понял(а)':'Verstanden'});
  dict.fr = makeDict({'Users':'Utilisateurs','Settings':'Paramètres','Photo':'Photo','Music':'Musique','Video':'Vidéo','Game':'Jeux','Network':'Réseau','Friends':'Amis','Language':'Langue','Choose interface language':'Choisir la langue','Close':'Fermer','Cancel':'Annuler','Refresh':'Actualiser','Open Steam':'Ouvrir Steam','Download Steam':'Télécharger Steam','Launch':'Lancer','Store Page':'Page du magasin','Steam Library':'Bibliothèque Steam','Local Photos':'Photos locales','Local Videos':'Vidéos locales','Local Music':'Musique locale','Я понял(а)':"J'ai compris",'Перед входом в раздел «Игры»':'Avant d’entrer dans Jeux'});
  dict.es = makeDict({'Users':'Usuarios','Settings':'Ajustes','Photo':'Foto','Music':'Música','Video':'Vídeo','Game':'Juegos','Network':'Red','Friends':'Amigos','Language':'Idioma','Choose interface language':'Elegir idioma','Close':'Cerrar','Cancel':'Cancelar','Refresh':'Actualizar','Open Steam':'Abrir Steam','Download Steam':'Descargar Steam','Launch':'Iniciar','Store Page':'Página de la tienda','Steam Library':'Biblioteca de Steam','Local Photos':'Fotos locales','Local Videos':'Vídeos locales','Local Music':'Música local','Я понял(а)':'Entendido','Перед входом в раздел «Игры»':'Antes de entrar en Juegos'});
  dict.it = makeDict({'Users':'Utenti','Settings':'Impostazioni','Photo':'Foto','Music':'Musica','Video':'Video','Game':'Giochi','Network':'Rete','Friends':'Amici','Language':'Lingua','Choose interface language':'Scegli lingua','Close':'Chiudi','Cancel':'Annulla','Refresh':'Aggiorna','Open Steam':'Apri Steam','Download Steam':'Scarica Steam','Launch':'Avvia','Store Page':'Pagina store','Steam Library':'Libreria Steam','Local Photos':'Foto locali','Local Videos':'Video locali','Local Music':'Musica locale','Я понял(а)':'Ho capito','Перед входом в раздел «Игры»':'Prima di entrare in Giochi'});
  dict.pt = makeDict({'Users':'Usuários','Settings':'Configurações','Photo':'Foto','Music':'Música','Video':'Vídeo','Game':'Jogos','Network':'Rede','Friends':'Amigos','Language':'Idioma','Choose interface language':'Escolher idioma','Close':'Fechar','Cancel':'Cancelar','Refresh':'Atualizar','Open Steam':'Abrir Steam','Download Steam':'Baixar Steam','Launch':'Iniciar','Store Page':'Página da loja','Steam Library':'Biblioteca Steam','Local Photos':'Fotos locais','Local Videos':'Vídeos locais','Local Music':'Música local','Я понял(а)':'Entendi','Перед входом в раздел «Игры»':'Antes de entrar em Jogos'});
  dict.tr = makeDict({'Users':'Kullanıcılar','Settings':'Ayarlar','Photo':'Fotoğraf','Music':'Müzik','Video':'Video','Game':'Oyunlar','Network':'Ağ','Friends':'Arkadaşlar','Language':'Dil','Choose interface language':'Arayüz dilini seç','Close':'Kapat','Cancel':'İptal','Refresh':'Yenile','Open Steam':"Steam'i Aç",'Download Steam':"Steam'i İndir",'Launch':'Başlat','Store Page':'Mağaza sayfası','Steam Library':'Steam Kütüphanesi','Local Photos':'Yerel Fotoğraflar','Local Videos':'Yerel Videolar','Local Music':'Yerel Müzik','Я понял(а)':'Anladım','Перед входом в раздел «Игры»':'Oyunlara girmeden önce'});
  dict.pl = makeDict({'Users':'Użytkownicy','Settings':'Ustawienia','Photo':'Zdjęcia','Music':'Muzyka','Video':'Wideo','Game':'Gry','Network':'Sieć','Friends':'Znajomi','Language':'Język','Choose interface language':'Wybierz język','Close':'Zamknij','Cancel':'Anuluj','Refresh':'Odśwież','Open Steam':'Otwórz Steam','Download Steam':'Pobierz Steam','Launch':'Uruchom','Store Page':'Strona sklepu','Steam Library':'Biblioteka Steam','Local Photos':'Lokalne zdjęcia','Local Videos':'Lokalne wideo','Local Music':'Lokalna muzyka','Я понял(а)':'Rozumiem','Перед входом в раздел «Игры»':'Przed wejściem do Gier'});
  dict.nl = makeDict({'Users':'Gebruikers','Settings':'Instellingen','Photo':'Foto','Music':'Muziek','Video':'Video','Game':'Games','Network':'Netwerk','Friends':'Vrienden','Language':'Taal','Choose interface language':'Kies taal','Close':'Sluiten','Cancel':'Annuleren','Refresh':'Vernieuwen','Open Steam':'Steam openen','Download Steam':'Steam downloaden','Launch':'Starten','Store Page':'Winkelpagina','Steam Library':'Steam-bibliotheek','Local Photos':'Lokale foto’s','Local Videos':'Lokale video’s','Local Music':'Lokale muziek','Я понял(а)':'Ik begrijp het','Перед входом в раздел «Игры»':'Voordat je Games opent'});
  dict.uk = makeDict({'Users':'Користувачі','Settings':'Налаштування','Photo':'Фото','Music':'Музика','Video':'Відео','Game':'Ігри','Network':'Мережа','Friends':'Друзі','Language':'Мова','Choose interface language':'Оберіть мову інтерфейсу','Close':'Закрити','Cancel':'Скасувати','Refresh':'Оновити','Open Steam':'Відкрити Steam','Download Steam':'Завантажити Steam','Launch':'Запустити','Store Page':'Сторінка в магазині','Steam Library':'Бібліотека Steam','Local Photos':'Локальні фото','Local Videos':'Локальні відео','Local Music':'Локальна музика','Я понял(а)':'Я зрозумів(ла)','Перед входом в раздел «Игры»':'Перед входом до розділу «Ігри»'});
  dict.ja = makeDict({'Users':'ユーザー','Settings':'設定','Photo':'フォト','Music':'ミュージック','Video':'ビデオ','Game':'ゲーム','Network':'ネットワーク','Friends':'フレンド','Language':'言語','Choose interface language':'表示言語を選択','Close':'閉じる','Cancel':'キャンセル','Refresh':'更新','Open Steam':'Steamを開く','Download Steam':'Steamをダウンロード','Launch':'起動','Store Page':'ストアページ','Steam Library':'Steamライブラリ','Local Photos':'ローカル写真','Local Videos':'ローカル動画','Local Music':'ローカル音楽','Я понял(а)':'了解しました','Перед входом в раздел «Игры»':'ゲームに入る前に'});
  dict.zh = makeDict({'Users':'用户','Settings':'设置','Photo':'照片','Music':'音乐','Video':'视频','Game':'游戏','Network':'网络','Friends':'好友','Language':'语言','Choose interface language':'选择界面语言','Close':'关闭','Cancel':'取消','Refresh':'刷新','Open Steam':'打开 Steam','Download Steam':'下载 Steam','Launch':'启动','Store Page':'商店页面','Steam Library':'Steam 库','Local Photos':'本地照片','Local Videos':'本地视频','Local Music':'本地音乐','Я понял(а)':'我知道了','Перед входом в раздел «Игры»':'进入“游戏”前'});
  dict.ko = makeDict({'Users':'사용자','Settings':'설정','Photo':'사진','Music':'음악','Video':'비디오','Game':'게임','Network':'네트워크','Friends':'친구','Language':'언어','Choose interface language':'인터페이스 언어 선택','Close':'닫기','Cancel':'취소','Refresh':'새로고침','Open Steam':'Steam 열기','Download Steam':'Steam 다운로드','Launch':'실행','Store Page':'스토어 페이지','Steam Library':'Steam 라이브러리','Local Photos':'로컬 사진','Local Videos':'로컬 비디오','Local Music':'로컬 음악','Я понял(а)':'확인했습니다','Перед входом в раздел «Игры»':'게임에 들어가기 전에'});

  var listeners = [];
  var currentCode = 'en';
  try {
    var saved = global.localStorage.getItem(STORAGE_KEY);
    if (saved && dict[saved]) currentCode = saved;
  } catch (_) {}

  function t(text) {
    if (typeof text !== 'string') return text;
    var table = dict[currentCode] || en;
    if (Object.prototype.hasOwnProperty.call(table, text)) return table[text];
    if (Object.prototype.hasOwnProperty.call(en, text)) return en[text]; // fallback keeps key
    return text;
  }

  function apply(root) {
    root = root || document;
    if (!root || !root.querySelectorAll) return;
    var nodes = root.querySelectorAll('[data-i18n],[data-i18n-placeholder],[data-i18n-title],[data-i18n-aria]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
      var k = el.getAttribute('data-i18n');
      if (k) el.textContent = t(k);
      var p = el.getAttribute('data-i18n-placeholder');
      if (p) el.setAttribute('placeholder', t(p));
      var ti = el.getAttribute('data-i18n-title');
      if (ti) el.setAttribute('title', t(ti));
      var a = el.getAttribute('data-i18n-aria');
      if (a) el.setAttribute('aria-label', t(a));
    }
  }

  function set(code) {
    if (!dict[code]) code = 'en';
    currentCode = code;
    try { global.localStorage.setItem(STORAGE_KEY, code); } catch (_) {}
    for (var i = 0; i < listeners.length; i++) try { listeners[i](code); } catch (_) {}
    apply(document);
    try { global.dispatchEvent(new CustomEvent('pe3:languagechange', { detail: { language: code } })); } catch (_) {}
  }

  global.XMBI18n = {
    languages: languages,
    current: function () { return currentCode; },
    set: set,
    t: t,
    apply: apply,
    onChange: function (cb) { if (typeof cb === 'function') listeners.push(cb); }
  };
})(window);
