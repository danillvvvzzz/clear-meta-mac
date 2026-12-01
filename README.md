# ClearMeta (macOS Edition)

Утилита для macOS (Apple Silicon): глубокая очистка метаданных фото и видео, вырезка AI-следов (`ComfyUI` JSON, `AIGC`, `Stable Diffusion`, `Midjourney`, `C2PA`), перекодирование видео/аудиопотоков и подмена EXIF/QuickTime-профилей устройств (`iPhone 17 Pro Max` и др.).

## Что умеет
- **Фото и Видео (пакетная обработка + Drag & Drop папок):**
  - Видео: `MP4`, `MOV`, `M4V`, `MKV`, `AVI`, `WEBM`
  - Фото: `JPG`, `JPEG`, `PNG`, `WEBP`, `HEIC`, `TIFF`
- **Анти-AI следы:** удаляет скрытые JSON-воркфлоу из `ComfyUI`, теги `AIGC`, PNG-чанки (`parameters`, `prompt`, `workflow`), `XMP`/`IPTC`/`C2PA`.
- **Перекодирование видео:** на Mac автоматически использует аппаратный `Apple VideoToolbox (H.264)` или программный `x264 (CRF 18)`, сбрасывает бинарные сигнатуры и пережимает аудио в `AAC-LC`.
- **Подмена профиля устройства:** `iPhone 17 Pro Max`, `iPhone 16 Pro Max`, `iPhone 15 Pro`, `Samsung Galaxy S25 Ultra`, `Google Pixel 10 Pro`, `Sony A7 IV` или режим «Только очистка».
- **Сдвиг даты и синхронизация в Finder:** сдвиг на 1–3, 3–7, 7–30 дней назад или своя дата, с обновлением системной даты файла (`mtime/atime`).
- **Уникализация хеша (Fake Hash) и конвертация PNG / WEBP → JPG.**
- **Без следов сторонних утилит в тегах** (пишет нативные обработчики дорожек вроде `Core Media Video` / `Core Media Audio`).

## Как получить готовый `.dmg` для Mac (через GitHub Actions)
Так как сборка нативного `.dmg` должна выполняться на macOS:
1. Создай приватный (или публичный) репозиторий на GitHub и запушь туда содержимое папки `clear-meta-mac`.
2. Открой вкладку **Actions** на GitHub — workflow **`Build ClearMeta for macOS`** запустится автоматически на облачном Mac (`macos-latest`).
3. После завершения открой последний запуск и скачай артефакт **`ClearMeta-macOS-arm64`** (внутри будут `.dmg` и `.zip`).

## Локальная сборка на самом MacBook
```bash
npm install
bash build/make-icon.sh
npm test
npm run build:mac
```
Готовый образ появится в `dist/ClearMeta-1.0.0-arm64.dmg`.

## Если macOS блокирует неподписанное приложение (Gatekeeper)
Так как приложение не подписано платным сертификатом Apple Developer, при первом запуске macOS может показать предупреждение. Чтобы разрешить запуск:
```bash
xattr -cr /Applications/ClearMeta.app
```
После этого приложение будет открываться обычным двойным кликом.
