# Контракты и данные

Это структурные контракты JavaScript: методы проверяются `assertContract` при создании приложения. Репозитории и платёжный шлюз асинхронные, logger/clock синхронные. Бизнес-сервисы получают зависимости через конструктор.

| Контракт | Методы | Назначение |
|---|---|---|
| IRepository | initialize, listBookings, getBooking, saveBooking, saveSettlement, deleteBooking, listPayments, getPaymentByKey | Чтение и запись без зависимости от хранилища |
| IPaymentGateway | charge, refund | Учебная реализация платёжного процесса |
| IEventLogger | record, list | Регистрация разрешённых сведений о событии |
| IClock | now | Текущее время Date; подменяется в тестах |
| IOperationLock | run | Последовательное выполнение изменяющих операций |
| IAuthProvider | initialize, middleware, router, createAccount | Аккаунты и сессии в SQL или памяти |

`saveSettlement(booking,payment)` сохраняет обе записи как одну операцию. В SQL используется транзакция, в памяти обе копии готовятся до изменения коллекций. Возвращаемые записи репозитория — отдельные объекты, их изменение не меняет хранилище.

## Методы сервисов

| Сервис | Метод | Вход → результат |
|---|---|---|
| BookingService | authorize | actor → разрешение или AUTH_REQUIRED |
| BookingService | withPrice | booking → запись с рассчитанной ценой для прежних SQL-данных |
| BookingService | get | actor, id → доступная запись или BOOKING_NOT_FOUND |
| BookingService | list | actor → доступные записи |
| BookingService | create | actor, BookingInput → новая запись |
| BookingService | ensureUpcoming | booking → проверка начала сеанса |
| BookingService | assertTransition | actor, booking, next → проверка статуса |
| BookingService | update | actor, id, patch → изменённая запись |
| BookingService | remove | actor, id → ok |
| PricingService | validateDuration | value → целые часы 1–24 |
| PricingService | quote | hours → сумма KZT, USD cents, пакеты, фиксированный курс |
| PricingService | catalog | без параметров → тарифы с суммами |
| AvailabilityService | validateSlot | slot → проверка даты/времени/часов |
| AvailabilityService | check | slot, excludeId? → свободные капсулы, количество |
| AvailabilityService | allocate | slot, excludeId? → номер капсулы или NO_CAPACITY |
| PaymentService | validateRequest | PaymentInput → проверка метода, согласия и ключа |
| PaymentService | paymentResult | booking, payment → результат или PAYMENT_DECLINED |
| PaymentService | pay | actor, bookingId, PaymentInput → booking и payment |
| PaymentService | receipt | actor, bookingId → booking и payment, demo |
| PaymentService | cancel | actor, bookingId → отменённая бронь, refunded |
| ReportService | requireAdmin | actor → разрешение или ADMIN_REQUIRED |
| ReportService | summary | actor, date range? → количество, суммы, статусы, часы |
| ReportService | events | actor → последние события |

## DTO и модели

`BookingInput`: `{name, phone, date:'YYYY-MM-DD', time:'HH:mm', duration:1..24}`. Сервер сам задаёт id, userId, capsuleId, status, amount, usdCents, rate и paymentStatus. Дата и время относятся к Asia/Qyzylorda, конец может находиться на следующих сутках.

`Booking`: входные поля и `{id,userId,status,capsuleId,amount,usdCents,rate,currency:'KZT',paymentStatus,createdAt}`. Статусы: new → processed → done; из new/processed возможна отмена через отдельную бизнес-операцию.

`PaymentInput`: `{method:'card'|'kaspi', scenario:'success'|'decline'|'unavailable', acceptedDemo:true, idempotencyKey}`. Цена не принимается от клиента. Ключ содержит 16–100 символов A-Z, a-z, цифры, _ или -.

`Payment`: `{id,bookingId,userId,amount,currency:'KZT',method,status,reference,idempotencyKey,createdAt,refundedAt,demo:true}`. Статус paid, declined или refunded. Денежная сумма — положительное целое число тенге.

`Tariff`: `{id,title,hours,usdCents}`, неизменяемая модель с положительными часами и ценой. `Capsule`: `{id,title}`, неизменяемая модель номера капсулы.

Ошибка: `{error:string,code:string,fields?:object,requestId:string}`. Успех изменения возвращает актуальную запись; успех оплаты — `{booking,payment}`. Проверки до записи не меняют состояние, отказ платежа отдельно фиксирует неуспешную попытку.

## Потоки данных и HTTP

| Действие UI | Запрос | Передаваемые данные | Ответ |
|---|---|---|---|
| Создание | POST /api/bookings | BookingInput | Booking, 201 |
| Просмотр | GET /api/bookings[/id] | cookie | Booking[] / Booking |
| Изменение | PATCH /api/bookings/:id | изменяемые поля | Booking |
| Удаление | DELETE /api/bookings/:id | ID | {ok:true} |
| Оплата | POST /api/bookings/:id/pay | PaymentInput | {booking,payment} |
| Квитанция | GET /api/bookings/:id/receipt | ID | {booking,payment,demo} |
| Отмена/возврат | POST /api/bookings/:id/cancel | ID | {booking,refunded} |
| Цена | GET /api/quote?duration=N | часы | quote |
| Тарифы | GET /api/tariffs | — | catalog |
| Места | GET /api/availability?date=...&time=...&duration=... | slot | available, capsules |
| Сводка | GET /api/admin/summary?from=...&to=... | диапазон дат сеансов | summary |
| Журнал | GET /api/admin/events | — | events[] |

Cookie сессии не передаётся в бизнес-модели. PublicUser содержит только id, имя, фамилию, телефон, логин и роль. Пароль, соль, хеш и код восстановления не включаются в DTO бронирования и события журнала.
