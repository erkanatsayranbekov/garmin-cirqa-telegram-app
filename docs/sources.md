# Источники и границы проверки

10 ноября 2026 года для реализации получена спецификация Garmin Connect Personal API 1.0.0, OpenAPI 3.0.1, с официальной страницы Swagger. Она содержит 26 путей GET и 109 схем. У операций нет operationId. Имена семейств в коде принадлежат приложению. Снимок сохраняет пути, параметры, типы, связи, перечисления и подтверждённые единицы. Тела примеров и длинные описания исключены. [Swagger Garmin](https://developer.garmin.com/gc-developer-program/personal/swagger-docs/)

Сборка документации содержит спецификацию внутри `component---src-pages-gc-developer-program-personal-swagger-docs-js-715115a6210d45afc282.js`. SHA-256 компактного исходного документа перед преобразованием равен `1ba9d4c8ee0b6bc7e79fef21670bce435a29594801bb90231298224cdeaf3e8e`. Команда `node scripts/import-contract.mjs /path/to/garmin-openapi.json` пересобирает снимок. Проверка реестра обнаруживает новый маршрут без классификации. [Сборка официальной документации](https://developer.garmin.com/component---src-pages-gc-developer-program-personal-swagger-docs-js-715115a6210d45afc282.js)

| Раздел | Использование |
|---|---|
| Health | Дневные сводки, сон, шаги, стресс, HRV, Body Battery, SpO₂, Fitness Age. Индивидуальные дозагрузки и отчёты опираются на описанные поля. |
| Activity | Пагинация тренировок, детали, workout, wellness-события и исходный FIT. |
| Women's Health | Получение записей только после включения владельцем `GARMIN_JOURNALS=cycle`. |
| User Profile | Настройки формата аккаунта классифицированы в отчёте. Зоны пульса доступны через каталог. |
| FIT Global Profile | Обработаны выбранные сообщения record, session, lap, length, set, workout_step и time_in_zone. Дополнительные поля датчиков видны, когда они содержатся в записи. |

У CIRQA документированы сон, фазы, HRV, Body Battery, пульс, дыхание, Pulse Ox, шаги, нагрузка и оценки формы. Garmin может объединять источники в аккаунте. Для обычных сводок используется подпись «Garmin Connect»; источник маршрута зависит от записавшего устройства. Телефон предоставляет connected GPS для CIRQA. Ссылки на подтверждения функций перечислены в `src/garmin/device.ts`. [CIRQA](https://www.garmin.com/en-GB/p/1989182/) · [Connected GPS](https://support.garmin.com/en-GB/?faq=0aPZYBMrrC38wtLAPuniP9)

Официальный клиент Garmin использован для проверки хоста, POST-обмена ApiKey, JWT exp, имён параметров, поиска с offset и скачивания архивов. Ключ и bearer читаются только сервером. [Официальный клиент](https://github.com/garmin/connect-personal-api-python) · [Garmin Personal API](https://developer.garmin.com/gc-developer-program/personal/personal-api/)

Универсальные поля-кортежи декодируются по индексам дескрипторов конкретного ответа. Для пульса и SpO₂ проверяются имена столбцов и пригодное время Unix в миллисекундах; исходное поле доступно в каталоге. При отсутствии подтверждённой пары время/значение кривая отсутствует. Body Battery загружается без chunks, чтобы получить доступные исходные точки. Значения min/max в сводке отображаются диапазоном. [Описание опубликованных примеров дескрипторов](https://github.com/awronski/gconnect/blob/main/GARMIN_CONNECT_PROTOCOL.md)

Формат Garmin задаёт порядок байтов, масштаб, смещение, CRC и недопустимые значения для типов. FIT-декодер возвращает только зарегистрированные профильные поля. Время преобразуется из эпохи FIT в UTC, координаты из semicircles в градусы. Пропускаются поля разработчика и неизвестные сообщения. Коды нестандартных упражнений остаются кодами. Размер HTTP-тела и распакованного FIT ограничен 16 МиБ. [FIT Protocol](https://developer.garmin.com/fit/protocol/) · [Activity File](https://developer.garmin.com/fit/file-types/activity/)

Для входа используются Telegram initData и серверная HMAC-SHA-256, для навигации и оформления — BackButton, события viewport и theme. [Telegram Mini Apps](https://core.telegram.org/bots/webapps)

Контрактный тест и синтетический FIT проверяют интерфейс и преобразования. Подтверждение наличия конкретного поля у владельца требует успешного ответа его Garmin Personal API или ранее сохранённой записи. Отсутствующий день учитывается как отсутствие измерения за день.
