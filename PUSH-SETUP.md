# إشعارات الويب (web push) — خطوات التشغيل

التطبيق بيبعت إشعار حقيقي في ميعاد كل مهمة حتى لو التطبيق مقفول خالص.
المكوّن اللي بيبعت هو Cloudflare Worker مجاني، والكود بتاعه في `push-worker.js`.

## 1) حساب Cloudflare
1. افتح https://dash.cloudflare.com/sign-up وسجّل بـ mwd77785@gmail.com.
2. فعّل الإيميل من الرسالة اللي هتوصله (Send verification email).
3. من القائمة: Workers & Pages → Create → Worker → سمّيه `dayorg-push` → Deploy.
4. Edit code → امسح اللي موجود → الصق محتوى `push-worker.js` كله → Deploy.

## 2) مخزن المواعيد (KV)
1. Workers & Pages → KV → Create namespace → الاسم `dayorg-sched`.
2. ارجع للـ Worker → Settings → Bindings → Add → KV namespace:
   - Variable name: `SCHED`
   - KV namespace: `dayorg-sched`

## 3) التشغيل كل دقيقة
Worker → Settings → Trigger Events → Cron Triggers → Add:
```
* * * * *
```

## 4) اللينك
هيبقى شكله: `https://dayorg-push.<اسم-الحساب>.workers.dev`
جرّبه: `https://dayorg-push.<account>.workers.dev/vapid` لازم يرجّع `{"key":"..."}`.

## 5) ربطه بالتطبيق
في `push.js` غيّر السطر:
```js
var ENDPOINT = '';   // → 'https://dayorg-push.<account>.workers.dev'
```
وارفع `push.js` (وبسّط رقم النسخة في `index.html` و`sw.js`).

## كيف بيشتغل
- أول ما المستخدم يحدد ميعاد لأول مرة: بنطلب إذن الإشعارات (لو لسه مش مسموح)،
  وبنسجّل اشتراك المتصفح عند الـ Worker، والـ Worker بيرجّع `sid` بيتخزن على الجهاز.
- مع كل مهمة ليها ميعاد: التطبيق بيبعت `POST /schedule` فيها `sid` + وقت الإرسال +
  نص المهمة، والـ Worker بيخزنها في KV بمفتاح `job:<timestamp>:<sid>:<tag>`.
- cron كل دقيقة بيشوف المواعيد اللي عدّت ويبعتلها Web Push (تشفير aes128gcm + VAPID)،
  وبيمسح المهمة من الطابور بعد الإرسال.
- لو المهمة اتمسحت أو اتعلمت خلصت أو الميعاد اتغيّر: التطبيق بيبعت `POST /cancel`
  بنفس الـ tag (وهو id المهمة) فالمواعيد القديمة بتتشال قبل ما تتبعت.
- مفاتيح VAPID بتتولد أول مرة لوحدها وبتتخزن في KV — مفيش أي مفتاح سري في الصفحة العامة.

## نقاط أمانة
- الإشعار بيوصل والتطبيق مقفول على أندرويد (كروم) وأغلب المتصفحات الحديثة.
- على iOS لازم التطبيق يكون مضاف للشاشة الرئيسية (iOS 16.4+).
- الصوت والاهتزاز بيجوا من نظام التشغيل حسب إعدادات الإشعارات على الموبايل.
