/** Every phrase the app shows, in Urdu. Names the person typed are left as they are. */
export const URDU: Record<string, string> = {};

const add = (block: string) => {
  for (const line of block.trim().split("\n")) {
    const [en, ur] = line.split("|");
    URDU[en] = ur;
  }
};

// Navigation, headings and buttons
add(`
Home|ہوم
Bills|بل
Bill|بل
Tasks|کام
Ask|پوچھیں
Add|شامل کریں
More|مزید
Back|واپس
Settings|سیٹنگز
Search|تلاش
Notifications|اطلاعات
Notification|اطلاع
Help|مدد
Vault|تجوری
Files|فائلیں
File|فائل
My files|میری فائلیں
Meter|میٹر
Medicines|دوائیں
Medicine|دوا
Medication|دوا
Fuel|پیٹرول
Documents|کاغذات
Document|کاغذ
Spending|خرچہ
Vehicles|گاڑیاں
Vehicle|گاڑی
Vehicles and fuel|گاڑیاں اور پیٹرول
Ask LifeSync|لائف سنک سے پوچھیں
Ask about your home|اپنے گھر کے بارے میں پوچھیں
Ask about your home…|اپنے گھر کے بارے میں پوچھیں…
Save|محفوظ کریں
Cancel|منسوخ
Delete|مٹائیں
Remove|ہٹائیں
Edit|تبدیل کریں
Undo|واپس لیں
Done|ہو گیا
Done.|ہو گیا۔
Open|کھولیں
Send|بھیجیں
Restore|واپس لائیں
Pay|ادا کریں
Paid|ادا شدہ
Unpaid|ادا نہیں ہوا
Late|تاخیر
Later|بعد میں
Today|آج
Tomorrow|کل
This week|اس ہفتے
No date|تاریخ نہیں
On|آن
Off|بند
Loading|لوڈ ہو رہا ہے
Please wait…|انتظار کریں…
Checking…|جانچ ہو رہی ہے…
Saving…|محفوظ ہو رہا ہے…
Reading…|پڑھا جا رہا ہے…
Thinking…|سوچ رہا ہے…
Encrypting…|خفیہ کیا جا رہا ہے…
Saved.|محفوظ ہو گیا۔
Deleted.|مٹا دیا گیا۔
Removed.|ہٹا دیا گیا۔
Something went wrong.|کچھ غلط ہو گیا۔
Try again|دوبارہ کوشش کریں
Not now|ابھی نہیں
Name|نام
optional|اختیاری
Date|تاریخ
Amount (Rs)|رقم (روپے)
Type|قسم
Company|کمپنی
Key|کلید
Text|متن
Message|پیغام
`);

// Home and lists
add(`
To pay in the next 30 days|اگلے 30 دن میں دینا ہے
Nothing to pay right now.|ابھی کچھ نہیں دینا۔
Nothing due|کچھ واجب الادا نہیں
Set up your home|اپنا گھر ترتیب دیں
Add your electricity meter|اپنا بجلی کا میٹر شامل کریں
Bills and the 200-unit warning|بل اور 200 یونٹ کی خبرداری
Add a medicine|دوا شامل کریں
Reminders to take it and to buy it|کھانے اور خریدنے کی یاد دہانی
Write a task|کام لکھیں
School fee, birthday, anything|اسکول فیس، سالگرہ، کچھ بھی
Take a photo|تصویر لیں
Of a bill or paper|بل یا کاغذ کی
Try sample data|نمونے کا ڈیٹا دیکھیں
Sample data|نمونے کا ڈیٹا
Sample data added.|نمونے کا ڈیٹا شامل ہو گیا۔
Sample data removed.|نمونے کا ڈیٹا ہٹا دیا گیا۔
Your home|آپ کا گھر
Save a copy of your data|اپنے ڈیٹا کی کاپی محفوظ کریں
Send it to Drive or WhatsApp, in case this phone is lost|اسے ڈرائیو یا واٹس ایپ پر بھیجیں تاکہ فون گم ہو تو ڈیٹا بچا رہے
Confirm before it reminds you|یاد دہانی سے پہلے تصدیق کریں
Takes one 4-digit code|صرف 4 ہندسوں کا ایک کوڈ
Show details|تفصیل دیکھیں
Open the file|فائل کھولیں
Mark as done|مکمل کریں
Mark as paid|ادا شدہ کریں
Marked as paid.|ادا شدہ کر دیا۔
Marked as not paid.|ادا نہیں ہوا کر دیا۔
Not paid yet? Undo|ابھی ادا نہیں کیا؟ واپس لیں
`);

// Tasks and medicines
add(`
To do|باقی کام
To check|جانچنا ہے
New task|نیا کام
Add a task|کام شامل کریں
My own task|میرا اپنا کام
My task|میرا کام
Save task|کام محفوظ کریں
Task saved.|کام محفوظ ہو گیا۔
What do you need to do?|آپ کو کیا کرنا ہے؟
School fee|اسکول فیس
Write what you need to do.|لکھیں کہ کیا کرنا ہے۔
All clear|سب مکمل
Nothing done yet|ابھی کچھ مکمل نہیں
Nothing to check|جانچنے کو کچھ نہیں
Things the AI is unsure about wait here.|جن چیزوں پر اے آئی کو یقین نہیں وہ یہاں رکھی جاتی ہیں۔
Add your own, like a school fee. Bills appear here too.|اپنا کام لکھیں، جیسے اسکول فیس۔ بل بھی یہاں نظر آتے ہیں۔
No amount or date|رقم یا تاریخ نہیں
Looks right|ٹھیک ہے
Added to your tasks.|کاموں میں شامل ہو گیا۔
Medicines today|آج کی دوائیں
All medicines|تمام دوائیں
Buy medicine|دوا خریدیں
Almost finished|ختم ہونے والی ہے
Taken|کھا لی
Stopped|بند
Add a refill|نیا پیک درج کریں
No medicines yet|ابھی کوئی دوا نہیں
Add one and you'll be reminded before it runs out.|دوا شامل کریں، ختم ہونے سے پہلے یاد دلایا جائے گا۔
I bought a new pack|میں نے نیا پیک خریدا
Stop reminders|یاد دہانی بند کریں
Start reminders again|یاد دہانی دوبارہ شروع کریں
Bought|خرید لی
New pack|نیا پیک
Bought on|خریدنے کی تاریخ
Tablets|گولیاں
Lasts (days)|کتنے دن چلے گا
Price (Rs)|قیمت (روپے)
Edit medicine|دوا تبدیل کریں
Medicine name|دوا کا نام
When to take it|کب کھانی ہے
Morning|صبح
Afternoon|دوپہر
Night|رات
Dose|خوراک
Who takes it|کون کھاتا ہے
Ammi, Abbu, me|امی، ابو، میں
One pack lasts (days)|ایک پیک کتنے دن چلتا ہے
Tablets in a pack|پیک میں گولیاں
Price of a pack (Rs)|پیک کی قیمت (روپے)
Add medicine|دوا شامل کریں
Medicine added.|دوا شامل ہو گئی۔
Its purchase history is deleted too.|اس کی خریداری کا ریکارڈ بھی مٹ جائے گا۔
Time to take your medicine|دوا کھانے کا وقت
`);

// Bills and meter
add(`
Add a bill|بل شامل کریں
Add bill|بل شامل کریں
Bill added.|بل شامل ہو گیا۔
Add your meter once|اپنا میٹر ایک بار شامل کریں
Type the reference number from any old bill. LifeSync keeps the amounts and due dates.|کسی پرانے بل سے ریفرنس نمبر لکھیں۔ لائف سنک رقم اور تاریخیں یاد رکھتا ہے۔
Reference number|ریفرنس نمبر
Account ID|اکاؤنٹ آئی ڈی
Printed on your bill|آپ کے بل پر لکھا ہے
Next, type your phone number and the letters in PTCL's picture.|اس کے بعد اپنا فون نمبر اور پی ٹی سی ایل کی تصویر کے حروف لکھیں۔
The app cannot fetch this company's bill. It keeps the number, opens their website, and you add the amount or a screenshot.|ایپ اس کمپنی کا بل خود نہیں لا سکتی۔ یہ نمبر محفوظ رکھتی ہے اور ویب سائٹ کھولتی ہے، رقم آپ لکھیں۔
Home meter|گھر کا میٹر
Message from family|گھر والوں کا پیغام
Paste it here to fill the form|فارم بھرنے کے لیے یہاں چسپاں کریں
Amount to pay (Rs)|دینے والی رقم (روپے)
Due date|آخری تاریخ
Electricity|بجلی
Gas|گیس
Water|پانی
Internet|انٹرنیٹ
Internet & Telecom|انٹرنیٹ اور فون
No bill yet|ابھی کوئی بل نہیں
No due date|آخری تاریخ نہیں
Due today|آج آخری تاریخ
Due tomorrow|کل آخری تاریخ
What you pay|آپ کو کتنا دینا ہے
If you pay today|اگر آج ادا کریں
Get bill|بل منگوائیں
Get latest bill|نیا بل منگوائیں
Getting your bill…|بل لایا جا رہا ہے…
Get your bill|اپنا بل منگوائیں
Add this bill|یہ بل شامل کریں
Add a newer bill|نیا بل شامل کریں
This is a sample bill. To get real ones, add your own meter from the Bills tab.|یہ نمونے کا بل ہے۔ اصل بل کے لیے بل والے صفحے سے اپنا میٹر شامل کریں۔
Getting bills automatically works in the Android app.|بل خود منگوانا اینڈرائیڈ ایپ میں ہوتا ہے۔
Enter a bill yourself|بل خود درج کریں
If their website is not working|اگر ان کی ویب سائٹ کام نہ کرے
Send to family|گھر والوں کو بھیجیں
Amount, due date and reference|رقم، آخری تاریخ اور ریفرنس
Open official website|سرکاری ویب سائٹ کھولیں
Copies your number, then opens their bill page|آپ کا نمبر کاپی کر کے ان کا بل صفحہ کھولتا ہے
Save summary as PDF|خلاصہ پی ڈی ایف میں محفوظ کریں
Remove this bill|یہ بل ہٹائیں
Remove this bill?|یہ بل ہٹانا ہے؟
This bill was removed|یہ بل ہٹا دیا گیا
Go back to see your other bills.|دوسرے بل دیکھنے کے لیے واپس جائیں۔
Copy reference number|ریفرنس نمبر کاپی کریں
Reference number copied.|ریفرنس نمبر کاپی ہو گیا۔
Could not copy.|کاپی نہیں ہو سکا۔
Edit bill|بل تبدیل کریں
Warn me above (Rs)|اس سے زیادہ پر خبردار کریں (روپے)
Split between (people)|کتنے لوگوں میں تقسیم
Your share|آپ کا حصہ
Pay this bill|یہ بل ادا کریں
Your number is copied and the app opens. Check the amount there, then come back and mark it as paid.|آپ کا نمبر کاپی ہو کر ایپ کھلے گی۔ وہاں رقم دیکھ کر ادا کریں، پھر واپس آ کر ادا شدہ کریں۔
Number copied. Paste it under bill payment.|نمبر کاپی ہو گیا۔ بل ادائیگی میں چسپاں کریں۔
Number copied. Paste it on their page.|نمبر کاپی ہو گیا۔ ان کے صفحے پر چسپاں کریں۔
Could not copy the number.|نمبر کاپی نہیں ہو سکا۔
A newer bill may be out. Open to get it.|نیا بل آ گیا ہو گا۔ کھول کر منگوائیں۔
Units used|استعمال شدہ یونٹ
200-unit check|200 یونٹ کی جانچ
Stay at 200 units or less|200 یونٹ یا کم رکھیں
If you use more than 200 units in any month, your rate goes up for six months.|اگر کسی مہینے 200 سے زیادہ یونٹ ہوئے تو چھ ماہ تک ریٹ بڑھ جاتا ہے۔
Now read your meter|اب میٹر دیکھ کر لکھیں
This month is past the limit.|اس مہینے حد پار ہو چکی ہے۔
Add today's reading|آج کی ریڈنگ لکھیں
Enter the reading on your last bill|پچھلے بل کی ریڈنگ لکھیں
Reading on your last bill|پچھلے بل کی میٹر ریڈنگ
Meter reading today|آج کی میٹر ریڈنگ
Meter reading now (units)|میٹر کی موجودہ ریڈنگ (یونٹ)
Meter reading on that bill (units)|اس بل پر میٹر ریڈنگ (یونٹ)
Day it was taken|ریڈنگ کی تاریخ
Your bill prints a present reading and the day it was taken. LifeSync counts from there.|بل پر موجودہ ریڈنگ اور تاریخ لکھی ہوتی ہے۔ لائف سنک وہیں سے گنتا ہے۔
Save reading|ریڈنگ محفوظ کریں
Take a photo of the meter|میٹر کی تصویر لیں
Take a photo of the bill|بل کی تصویر لیں
The Android app can read the number from a photo.|اینڈرائیڈ ایپ تصویر سے نمبر پڑھ سکتی ہے۔
Check it against the meter before saving.|محفوظ کرنے سے پہلے میٹر سے ملا لیں۔
No number found. Take it closer, or type it.|نمبر نہیں ملا۔ قریب سے تصویر لیں یا خود لکھیں۔
units left|یونٹ باقی
units over|یونٹ زیادہ
Fill from screenshot or PDF|اسکرین شاٹ یا پی ڈی ایف سے بھریں
Reading the bill…|بل پڑھا جا رہا ہے…
Bill month|بل کا مہینہ
Amount after due date (Rs)|آخری تاریخ کے بعد رقم (روپے)
Save bill|بل محفوظ کریں
Bill saved.|بل محفوظ ہو گیا۔
Your new bill is here.|آپ کا نیا بل آ گیا۔
Your new bill is here|آپ کا نیا بل آ گیا
Your bill is up to date.|آپ کا بل تازہ ہے۔
Phone number with area code|ایریا کوڈ کے ساتھ فون نمبر
Type the letters|حروف لکھیں
Type the digits|ہندسے لکھیں
New picture|نئی تصویر
Letter after your reference number|ریفرنس نمبر کے بعد کا حرف
U (urban)|U (شہری)
R (rural)|R (دیہی)
Those digits did not match. Try the new picture.|ہندسے نہیں ملے۔ نئی تصویر پر کوشش کریں۔
The meter cannot go down|میٹر پیچھے نہیں جا سکتا
Type the number on the meter.|میٹر پر لکھا نمبر لکھیں۔
An electricity reference number has 14 digits. Check your bill.|بجلی کے ریفرنس نمبر میں 14 ہندسے ہوتے ہیں۔ بل دیکھیں۔
You already track that number.|یہ نمبر پہلے سے شامل ہے۔
Enter the reference number|ریفرنس نمبر لکھیں
That number looks too short. Check your bill.|نمبر چھوٹا لگتا ہے۔ بل دیکھیں۔
Enter the amount to pay|دینے والی رقم لکھیں
The amount after the due date cannot be less than the amount to pay.|آخری تاریخ کے بعد کی رقم کم نہیں ہو سکتی۔
`);

// Vehicles and spending
add(`
Add a vehicle|گاڑی شامل کریں
No vehicles yet|ابھی کوئی گاڑی نہیں
Add your car or bike to see what fuel costs you.|پیٹرول کا خرچ دیکھنے کے لیے گاڑی یا بائیک شامل کریں۔
Add fill-up|پیٹرول درج کریں
Save fill-up|محفوظ کریں
Fill-up saved.|پیٹرول درج ہو گیا۔
Fill-up deleted.|اندراج مٹا دیا گیا۔
Fill-ups|پیٹرول کے اندراج
Edit fill-up|اندراج تبدیل کریں
Delete fill-up|اندراج مٹائیں
Fuel fill-up|پیٹرول کا اندراج
Fuel prices|پیٹرول کی قیمتیں
Petrol|پیٹرول
Diesel|ڈیزل
Light diesel|لائٹ ڈیزل
Kerosene|مٹی کا تیل
CNG|سی این جی
Electric|الیکٹرک
Get today's prices|آج کی قیمتیں لیں
Getting prices…|قیمتیں لائی جا رہی ہیں…
Prices updated.|قیمتیں تازہ ہو گئیں۔
Works in the Android app|اینڈرائیڈ ایپ میں چلتا ہے
Estimate monthly cost|ماہانہ خرچ کا اندازہ
Monthly fuel estimate|ماہانہ پیٹرول کا اندازہ
Distance in a month (km)|ماہانہ فاصلہ (کلومیٹر)
Average (km per litre)|اوسط (کلومیٹر فی لیٹر)
Price per litre (Rs)|فی لیٹر قیمت (روپے)
Litres|لیٹر
Meter reading (km)|میٹر ریڈنگ (کلومیٹر)
Search car or bike|گاڑی یا بائیک تلاش کریں
Fuel|ایندھن
Number plate|نمبر پلیٹ
Add vehicle|گاڑی شامل کریں
Vehicle added.|گاڑی شامل ہو گئی۔
Vehicle removed.|گاڑی ہٹا دی گئی۔
Its fill-ups are deleted too.|اس کے اندراج بھی مٹ جائیں گے۔
No spending yet|ابھی کوئی خرچ نہیں
Bills, fuel and medicines you add show up here month by month.|آپ کے بل، پیٹرول اور دوائیں یہاں مہینہ وار نظر آئیں گی۔
Where it goes|پیسہ کہاں جاتا ہے
Everything else|باقی سب
All paid|سب ادا ہو گیا
Nothing recorded|کوئی اندراج نہیں
`);

// Papers, files and the vault
add(`
Save a paper|کاغذ محفوظ کریں
Take photo|تصویر لیں
Choose photo or PDF|تصویر یا پی ڈی ایف چنیں
Choose file|فائل چنیں
Choose chat file|چیٹ فائل چنیں
Open camera|کیمرہ کھولیں
Message or note|پیغام یا نوٹ
Paste it here|یہاں چسپاں کریں
School letter, warranty|اسکول کا خط، وارنٹی
Remind me on|اس دن یاد دلائیں
With a free AI key the app can read papers for you|مفت اے آئی کلید ہو تو ایپ کاغذ خود پڑھ سکتی ہے
Give it a name.|اس کا نام لکھیں۔
Add to vault|تجوری میں رکھیں
Add a file|فائل شامل کریں
Paste a message|پیغام چسپاں کریں
WhatsApp chat|واٹس ایپ چیٹ
WhatsApp chat export|واٹس ایپ چیٹ ایکسپورٹ
Papers and messages|کاغذات اور پیغامات
Type it in|خود لکھیں
Bill reference number|بل کا ریفرنس نمبر
Bill, letter or prescription|بل، خط یا نسخہ
Photo or PDF from phone|فون سے تصویر یا پی ڈی ایف
Encrypted on this phone. Never sent to the AI.|اسی فون پر خفیہ رہتا ہے۔ اے آئی کو کبھی نہیں بھیجا جاتا۔
CNIC, degree, contract|شناختی کارڈ، ڈگری، معاہدہ
Unlock vault|تجوری کھولیں
Keep in vault|تجوری میں رکھیں
Read it|پڑھیں
Lay the paper flat in good light.|کاغذ کو اچھی روشنی میں سیدھا رکھیں۔
In WhatsApp: open the chat, Export chat, Without media. Then pick the .txt file.|واٹس ایپ میں چیٹ کھولیں، ایکسپورٹ چیٹ، بغیر میڈیا۔ پھر txt فائل چنیں۔
A PDF or picture up to 10 MB.|10 ایم بی تک پی ڈی ایف یا تصویر۔
Saved in your vault.|تجوری میں محفوظ ہو گیا۔
Vault is locked|تجوری بند ہے
Vault files are encrypted on this phone.|تجوری کی فائلیں اس فون پر خفیہ رہتی ہیں۔
Unlock|کھولیں
Vault is empty|تجوری خالی ہے
No files yet|ابھی کوئی فائل نہیں
Tap + to add an ID card, certificate or any private photo or PDF. It is never sent to the AI.|شناختی کارڈ، سرٹیفکیٹ یا کوئی نجی کاغذ رکھنے کے لیے + دبائیں۔ یہ اے آئی کو نہیں بھیجا جاتا۔
Photos, PDFs and messages you add show up here.|آپ کی تصویریں، پی ڈی ایف اور پیغامات یہاں نظر آئیں گے۔
Private file|نجی فائل
This file is locked|یہ فائل بند ہے
It is in your vault.|یہ آپ کی تجوری میں ہے۔
Enter PIN|پن لکھیں
Found in this file|اس فائل میں ملا
Move to vault|تجوری میں ڈالیں
Move out of vault|تجوری سے نکالیں
Moved to vault.|تجوری میں ڈال دیا۔
Moved out of vault.|تجوری سے نکال دیا۔
Delete file|فائل مٹائیں
Delete this file?|یہ فائل مٹانی ہے؟
The tasks found in it are deleted too.|اس سے بنے کام بھی مٹ جائیں گے۔
File deleted.|فائل مٹا دی گئی۔
Share or save|بھیجیں یا محفوظ کریں
Open PDF|پی ڈی ایف کھولیں
`);

// Search, assistant and notifications
add(`
Bills, medicines, cars, files|بل، دوائیں، گاڑیاں، فائلیں
Search everything|سب میں تلاش کریں
Type at least two letters.|کم از کم دو حروف لکھیں۔
No results|کچھ نہیں ملا
Answers come from what you saved on this phone.|جواب اسی فون میں محفوظ معلومات سے آتے ہیں۔
What should I pay first?|مجھے پہلے کیا ادا کرنا چاہیے؟
What is due this week?|اس ہفتے کیا دینا ہے؟
Which medicines do I take?|میں کون سی دوائیں کھاتا ہوں؟
How many units are left?|کتنے یونٹ باقی ہیں؟
Add a free AI key for any question|ہر سوال کے لیے مفت اے آئی کلید شامل کریں
No notifications|کوئی اطلاع نہیں
Reminders and new bills show up here.|یاد دہانیاں اور نئے بل یہاں نظر آتے ہیں۔
Mark all as read|سب پڑھا ہوا کریں
Reminder|یاد دہانی
Reminders|یاد دہانیاں
Medicine refill due|دوا خریدنے کا وقت
Budget alert|بجٹ خبرداری
LifeSync reminder|لائف سنک کی یاد دہانی
Read your meter|میٹر دیکھیں
Add today's number to see how many units you have left.|باقی یونٹ دیکھنے کے لیے آج کی ریڈنگ لکھیں۔
`);

// Settings, lock and backup
add(`
Language|زبان
Text size|حروف کا سائز
Normal|عام
Big|بڑا
Biggest|سب سے بڑا
Simple answers|آسان جواب
Security|حفاظت
App lock|ایپ لاک
Asks when you open the app|ایپ کھولتے وقت پوچھتا ہے
Anyone with the phone can look|فون ہاتھ میں لینے والا دیکھ سکتا ہے
Fingerprint|فنگر پرنٹ
For the app and the vault|ایپ اور تجوری کے لیے
Change PIN|پن بدلیں
Used by the app lock and vault|ایپ لاک اور تجوری کے لیے
Colour|رنگ
Lime|سبز
Yellow|پیلا
Blue|نیلا
Coral|نارنجی
AI (optional): lets the app read photos of papers|اے آئی (اختیاری): ایپ کاغذ کی تصویر پڑھ سکتی ہے
Gemini API key|جیمنی اے آئی کلید
Saved on this phone|اس فون پر محفوظ
Not added yet|ابھی شامل نہیں
Get a free key|مفت کلید حاصل کریں
Save and test|محفوظ کر کے جانچیں
Paste your key|اپنی کلید چسپاں کریں
Your key works.|آپ کی کلید کام کر رہی ہے۔
Backup|بیک اپ
Save backup|بیک اپ محفوظ کریں
Backup saved.|بیک اپ محفوظ ہو گیا۔
Do this before updating or uninstalling|اپڈیٹ یا ان انسٹال سے پہلے یہ کریں
Restore backup|بیک اپ واپس لائیں
Restore this backup?|یہ بیک اپ واپس لانا ہے؟
Everything now on this phone is replaced.|فون میں موجود سب کچھ بدل جائے گا۔
Pick the backup file you saved earlier.|پہلے محفوظ کی ہوئی بیک اپ فائل چنیں۔
Choose backup file|بیک اپ فائل چنیں
That file is not a LifeSync backup.|یہ لائف سنک کا بیک اپ نہیں۔
About|تعارف
Sent as phone notifications|فون نوٹیفکیشن کی صورت میں
Shown inside the app in a browser|براؤزر میں ایپ کے اندر دکھائی جاتی ہیں
Everything is saved on this phone. Text and photos you ask the AI to read are sent to Google. The key is not included in backups.|سب کچھ اسی فون پر محفوظ ہے۔ صرف وہ متن اور تصویریں گوگل کو جاتی ہیں جو آپ اے آئی سے پڑھواتے ہیں۔ کلید بیک اپ میں شامل نہیں ہوتی۔
Lock LifeSync?|لائف سنک کو لاک کریں؟
Ask for your fingerprint or a PIN, so nobody else holding your phone can see your bills and files.|فنگر پرنٹ یا پن پوچھا جائے گا تاکہ کوئی اور آپ کے بل اور فائلیں نہ دیکھ سکے۔
Turn on lock|لاک آن کریں
Turn on app lock|ایپ لاک آن کریں
LifeSync is locked|لائف سنک بند ہے
Open vault|تجوری کھولیں
Confirm it's you|تصدیق کریں کہ آپ ہیں
Create a PIN|پن بنائیں
Choose a new PIN|نیا پن چنیں
Enter it again|دوبارہ لکھیں
Enter your PIN|اپنا پن لکھیں
4 to 6 digits. Then press the tick.|4 سے 6 ہندسے، پھر ٹک دبائیں۔
Remember it. A forgotten PIN cannot be recovered, and the vault has to be erased.|اسے یاد رکھیں۔ بھولا ہوا پن واپس نہیں ملتا اور تجوری مٹانی پڑتی ہے۔
The PINs did not match. Try again.|دونوں پن مختلف ہیں۔ دوبارہ کوشش کریں۔
Wrong PIN|غلط پن
PIN changed.|پن بدل گیا۔
Forgot PIN?|پن بھول گئے؟
Delete digit|ہندسہ مٹائیں
Use your fingerprint?|فنگر پرنٹ استعمال کریں؟
Use fingerprint|فنگر پرنٹ استعمال کریں
Unlock with a touch. Your PIN still works.|انگلی لگا کر کھولیں۔ پن بھی کام کرے گا۔
Erase everything?|سب کچھ مٹانا ہے؟
Erase the vault?|تجوری مٹانی ہے؟
Erase everything|سب مٹائیں
Erase vault|تجوری مٹائیں
Keep trying|دوبارہ کوشش
Without your PIN or fingerprint the only way in is to start again. All bills, tasks and files on this phone are deleted. You can restore a backup afterwards.|پن یا فنگر پرنٹ کے بغیر صرف نئے سرے سے شروع ہو سکتا ہے۔ تمام بل، کام اور فائلیں مٹ جائیں گی۔ بعد میں بیک اپ واپس لا سکتے ہیں۔
Without your PIN or fingerprint nobody can read the vault. Every file in it is deleted and the app lock is turned off.|پن یا فنگر پرنٹ کے بغیر تجوری کوئی نہیں پڑھ سکتا۔ اس کی ہر فائل مٹ جائے گی اور ایپ لاک بند ہو جائے گا۔
`);

// Help
add(`
How do I add an electricity bill?|بجلی کا بل کیسے شامل کروں؟
Press the + button, then Bill reference number. Type the 14 digits printed on your bill.|+ بٹن دبائیں، پھر بل کا ریفرنس نمبر۔ بل پر لکھے 14 ہندسے لکھیں۔
How do I pay a bill?|بل کیسے ادا کروں؟
Open the bill and press Pay. Your number is copied and your payment app opens. Pay there, then press Mark as paid here.|بل کھول کر ادا کریں دبائیں۔ نمبر کاپی ہو کر آپ کی پیمنٹ ایپ کھلے گی۔ وہاں ادا کریں، پھر یہاں ادا شدہ کریں۔
How does the 200-unit check work?|200 یونٹ کی جانچ کیسے ہوتی ہے؟
Type the meter reading from your last bill. Then type what the meter shows now, every few days. The app warns you before you pass 200 units.|پچھلے بل کی ریڈنگ لکھیں۔ پھر ہر چند دن بعد میٹر کی موجودہ ریڈنگ لکھیں۔ 200 یونٹ سے پہلے ایپ خبردار کرتی ہے۔
How do I get medicine reminders?|دوا کی یاد دہانی کیسے ملے گی؟
Add the medicine and choose Morning, Afternoon or Night. The phone reminds you at that time.|دوا شامل کریں اور صبح، دوپہر یا رات چنیں۔ فون اسی وقت یاد دلائے گا۔
What is the AI key?|اے آئی کلید کیا ہے؟
It is a free password from Google that lets the app read photos of papers for you. The app works without it.|یہ گوگل کا ایک مفت پاس ورڈ ہے جس سے ایپ کاغذ کی تصویر پڑھ سکتی ہے۔ ایپ اس کے بغیر بھی چلتی ہے۔
What happens if I forget my PIN?|پن بھول جاؤں تو کیا ہو گا؟
Nobody can open the vault without your PIN or fingerprint. You would have to erase it.|پن یا فنگر پرنٹ کے بغیر تجوری کوئی نہیں کھول سکتا۔ اسے مٹانا پڑے گا۔
How do I keep my data safe?|اپنا ڈیٹا کیسے محفوظ رکھوں؟
Settings, then Save backup. Send that file to your own WhatsApp or Google Drive.|سیٹنگز میں بیک اپ محفوظ کریں۔ وہ فائل اپنے واٹس ایپ یا گوگل ڈرائیو پر بھیج دیں۔
Is my data sent anywhere?|کیا میرا ڈیٹا کہیں بھیجا جاتا ہے؟
No. It stays on this phone. Only text and photos you ask the AI to read are sent to Google.|نہیں۔ یہ اسی فون پر رہتا ہے۔ صرف وہ چیزیں گوگل کو جاتی ہیں جو آپ اے آئی سے پڑھواتے ہیں۔
`);

// The meter, the Next list, paper bills and examples
add(`
Electricity, gas, internet, water|بجلی، گیس، انٹرنیٹ، پانی
See original bill|اصل بل دیکھیں
Original bill|اصل بل
As the company shows it. You can download it.|جیسا کمپنی دکھاتی ہے۔ آپ اسے محفوظ کر سکتے ہیں۔
Type the picture code once to get it|دیکھنے کے لیے ایک بار تصویر کا کوڈ لکھیں
Bigger|بڑا
Smaller|چھوٹا
Save PDF|پی ڈی ایف محفوظ کریں
Share|بھیجیں
Saved in Downloads.|ڈاؤن لوڈز میں محفوظ ہو گیا۔
Save this bill in LifeSync|یہ بل لائف سنک میں محفوظ کریں
The original bill is kept too. Check these figures against it before saving.|اصل بل بھی محفوظ رہے گا۔ محفوظ کرنے سے پہلے رقم اس سے ملا لیں۔
Opens inside LifeSync. Your number is copied.|لائف سنک کے اندر کھلتی ہے۔ آپ کا نمبر کاپی ہو جاتا ہے۔
Your number is copied, then their page opens|آپ کا نمبر کاپی ہو کر ان کا صفحہ کھلتا ہے
This company wants you on its own website. It opens inside LifeSync. When you see the bill, press Save this bill.|یہ کمپنی اپنی ویب سائٹ پر بل دکھاتی ہے۔ وہ لائف سنک کے اندر کھلے گی۔ بل نظر آئے تو محفوظ کریں کا بٹن دبائیں۔
This company wants you on its own website. It opens inside LifeSync, and you save the bill from there.|یہ کمپنی اپنی ویب سائٹ پر بل دکھاتی ہے۔ وہ لائف سنک کے اندر کھلے گی اور آپ وہیں سے بل محفوظ کریں گے۔
Check the bill on their website, then add it here.|ان کی ویب سائٹ پر بل دیکھیں، پھر یہاں شامل کریں۔
Consumer number (Account ID)|صارف نمبر (اکاؤنٹ آئی ڈی)
An SNGPL consumer number has 11 digits. It is printed as Account ID on the bill.|سوئی گیس کے صارف نمبر میں 11 ہندسے ہوتے ہیں۔ بل پر اسے اکاؤنٹ آئی ڈی لکھا ہوتا ہے۔
That did not match. Type the new picture exactly as it is shown.|کوڈ نہیں ملا۔ نئی تصویر کو بالکل ویسے ہی لکھیں جیسے نظر آ رہی ہے۔
The original of this bill was not kept. Get the bill again.|اس بل کی اصل کاپی محفوظ نہیں۔ بل دوبارہ منگوائیں۔
The PDF could not be made from this bill.|اس بل کی پی ڈی ایف نہیں بن سکی۔
Next|اب کیا کرنا ہے
Hide|چھپائیں
New bill arrived? Start a new month|نیا بل آ گیا؟ نیا مہینہ شروع کریں
This month|اس مہینے
Medicine|دوا
Task|کام
Photo of a paper|کاغذ کی تصویر
Nothing is due. You are up to date.|کچھ واجب الادا نہیں۔ سب کام مکمل ہیں۔
Type the letters from their picture|ان کی تصویر کے حروف لکھیں
Taken.|کھا لی۔
of 200|200 میں سے
units|یونٹ
No reading yet|ابھی کوئی ریڈنگ نہیں
Open meter|میٹر کھولیں
Electricity units|بجلی کے یونٹ
Add your meter|اپنا میٹر شامل کریں
Add reading|ریڈنگ لکھیں
No meter yet|ابھی میٹر شامل نہیں
Add your electricity meter to see your units and bills here.|یہاں یونٹ اور بل دیکھنے کے لیے اپنا بجلی کا میٹر شامل کریں۔
Start counting|گنتی شروع کریں
Enter the reading on your last bill. Units are counted from there.|پچھلے بل کی ریڈنگ لکھیں۔ یونٹ وہیں سے گنے جائیں گے۔
New month|نیا مہینہ
The last count is finished. Enter the reading on your newest bill.|پچھلی گنتی مکمل ہو گئی۔ نئے بل کی ریڈنگ لکھیں۔
Month finished|مہینہ مکمل
Your 30 days are over. When the new bill comes, enter its reading.|آپ کے 30 دن پورے ہو گئے۔ نیا بل آئے تو اس کی ریڈنگ لکھیں۔
Over the limit|حد سے زیادہ
Close to the limit|حد کے قریب
Under the limit|حد کے اندر
Old reading|پرانی ریڈنگ
Too early to say|ابھی کہنا جلدی ہے
Add a reading tomorrow to see where this month is heading.|کل ایک ریڈنگ اور لکھیں تاکہ مہینے کا اندازہ ہو سکے۔
At this pace you may already be over 200. Read your meter to check.|اس رفتار سے شاید 200 پار ہو چکے ہوں۔ میٹر دیکھ کر تصدیق کریں۔
You have used all 200 units.|آپ پورے 200 یونٹ استعمال کر چکے ہیں۔
Overdue|تاریخ گزر چکی
Due soon|جلد ادا کریں
Not paid yet|ابھی ادا نہیں ہوا
Units|یونٹ
After due date|آخری تاریخ کے بعد
No bills yet|ابھی کوئی بل نہیں
Type the number from any old bill once. The amount and due date then stay here.|کسی پرانے بل کا نمبر ایک بار لکھیں۔ رقم اور آخری تاریخ یہیں رہیں گی۔
Example|نمونہ
No tasks|کوئی کام نہیں
What you finish moves here.|مکمل کام یہاں آ جاتے ہیں۔
You are reminded to take it, and to buy it before it runs out.|کھانے کی اور ختم ہونے سے پہلے خریدنے کی یاد دہانی ملے گی۔
Bills, fuel and medicines you add are totalled here each month.|آپ کے بل، پیٹرول اور دواؤں کا ہر مہینے کا کل خرچ یہاں آئے گا۔
Go to bills|بل دیکھیں
See your tasks|اپنے کام دیکھیں
Keep ID cards and certificates here. They are never sent to the AI.|شناختی کارڈ اور سرٹیفکیٹ یہاں رکھیں۔ یہ اے آئی کو کبھی نہیں بھیجے جاتے۔
Keep bills, letters and warranties here.|بل، خط اور وارنٹی یہاں رکھیں۔
Type at least two letters, in English or Urdu.|کم از کم دو حروف لکھیں، انگریزی یا اردو میں۔
Doctor's appointment|ڈاکٹر سے ملاقات
Water bill|پانی کا بل
Is this Rs 650 or Rs 850?|یہ 650 روپے ہیں یا 850؟
Blood pressure tablet|بلڈ پریشر کی گولی
Vitamin D|وٹامن ڈی
Ammi|امی
Abbu|ابو
This month|اس مہینے
Fridge warranty|فریج کی وارنٹی
Ends in March|مارچ میں ختم
School letter|اسکول کا خط
CNIC copy|شناختی کارڈ کی کاپی
Degree|ڈگری
Bill due soon|بل کی تاریخ قریب ہے
Finds your electricity bills|آپ کے بجلی کے بل ملتے ہیں
Finds the medicine|دوا ملتی ہے
New|نیا
Type a question|سوال لکھیں
Is anything late?|کیا کوئی چیز لیٹ ہے؟
How much did I spend on fuel this month?|اس مہینے پیٹرول پر کتنا خرچ ہوا؟
What are my reference numbers?|میرے ریفرنس نمبر کیا ہیں؟
From what you saved|آپ کی محفوظ معلومات سے
Answers come from what you saved in the app.|جواب ایپ میں محفوظ معلومات سے آتے ہیں۔
Add a bill, medicine or task first. Then ask about it here.|پہلے بل، دوا یا کام شامل کریں، پھر یہاں پوچھیں۔
AI|اے آئی
Optional. It reads photos of papers and answers any question.|اختیاری۔ یہ کاغذ کی تصویر پڑھتی ہے اور ہر سوال کا جواب دیتی ہے۔
Your data is saved on this phone. If you use the AI, the photo or text you give it goes to Google. A question you type also sends your open tasks and bills, so it can answer.|آپ کا ڈیٹا اسی فون پر محفوظ ہے۔ اگر آپ اے آئی استعمال کریں تو دی گئی تصویر یا متن گوگل کو جاتا ہے۔ سوال لکھنے پر آپ کے باقی کام اور بل بھی بھیجے جاتے ہیں تاکہ جواب مل سکے۔
The key is not included in backups.|کلید بیک اپ میں شامل نہیں ہوتی۔
Your data is saved on this phone. If you use the AI, the photo or text you give it goes to Google. A question you type also sends your open tasks and bills, so it can answer. The key is not included in backups.|آپ کا ڈیٹا اسی فون پر محفوظ ہے۔ اگر آپ اے آئی استعمال کریں تو دی گئی تصویر یا متن گوگل کو جاتا ہے۔ سوال لکھنے پر آپ کے باقی کام اور بل بھی بھیجے جاتے ہیں تاکہ جواب مل سکے۔ کلید بیک اپ میں شامل نہیں ہوتی۔
This is a sample bill. To get real ones, add your own meter from the Bills tab.|یہ نمونے کا بل ہے۔ اصل بل کے لیے بل والے صفحے سے اپنا میٹر شامل کریں۔
`);

const MONTHS: Record<string, string> = { Jan: "جنوری", Feb: "فروری", Mar: "مارچ", Apr: "اپریل", May: "مئی", Jun: "جون", Jul: "جولائی", Aug: "اگست", Sep: "ستمبر", Sept: "ستمبر", Oct: "اکتوبر", Nov: "نومبر", Dec: "دسمبر", January: "جنوری", February: "فروری", March: "مارچ", April: "اپریل", June: "جون", July: "جولائی", August: "اگست", September: "ستمبر", October: "اکتوبر", November: "نومبر", December: "دسمبر" };
const month = "(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)";

const lower: Record<string, string> = {};

/** Phrases with a number, date or name inside. $1 is kept as it is; {1} is translated too. */
const PATTERNS: Array<[RegExp, string]> = [
  [new RegExp(`^(\\d{1,2}) ${month}( \\d{4})?$`, "i"), "$1 {2}$3"],
  [new RegExp(`^${month}( \\d{4})?$`), "{1}$2"],
  [/^(\d+) payments?, first (.+)$/, "$1 ادائیگیاں، پہلی {2}"],
  [/^(\d+) payments?$/, "$1 ادائیگیاں"],
  [/^[Ii]n (\d+) days$/, "$1 دن میں"],
  [/^(\d+) days? late$/, "$1 دن لیٹ"],
  [/^(\d+) days left$/, "$1 دن باقی"],
  [/^(\d+) units$/, "$1 یونٹ"],
  [/^(\w+): (\d+) units, (Rs [\d,]+)$/, "{1}: $2 یونٹ، $3"],
  [/^Due (today|tomorrow)$/, "{1} آخری تاریخ"],
  [/^Due in (\d+) days$/, "$1 دن میں آخری تاریخ"],
  [/^Due (\d.+)$/, "آخری تاریخ {1}"],
  [/^Since (\d.+)$/, "{1} سے باقی"],
  [/^Today, (\d.+)$/, "آج {1}"],
  [/^Buy (today|tomorrow|in \d+ days|\d+ days? late|\d+ \w+)$/, "{1} خریدیں"],
  [/^Buy (.+)$/, "$1 خریدیں"],
  [/^See all (\d+)$/, "تمام $1 دیکھیں"],
  [/^(Rs [\d,]+) to pay in 30 days$/, "30 دن میں $1 دینے ہیں"],
  [/^You are (\d+) units over 200 this month\.$/, "اس مہینے آپ 200 سے $1 یونٹ اوپر ہیں۔"],
  [/^Last read (\d+) days ago\. Read your meter again to see where you are\.$/, "آخری ریڈنگ $1 دن پرانی ہے۔ دوبارہ میٹر دیکھ کر لکھیں۔"],
  [/^At this pace you will cross 200 around (.+)\.$/, "اس رفتار سے {1} کے قریب 200 پار ہو جائیں گے۔"],
  [/^At this pace you will finish at about (\d+) units\.$/, "اس رفتار سے مہینہ تقریباً $1 یونٹ پر ختم ہو گا۔"],
  [/^Only (\d+) units left for (\d+) days?\.$/, "$2 دن کے لیے صرف $1 یونٹ باقی ہیں۔"],
  [/^(\d+) (more|fewer) than (\w+)$/, "{3} سے $1 {2}"],
  [/^Same as (\w+)$/, "{1} کے برابر"],
  [/^(\d+) of 200 units\. Open meter$/, "200 میں سے $1 یونٹ۔ میٹر کھولیں"],
  [/^(\d+) of 200 units$/, "200 میں سے $1 یونٹ"],
  [/^(\d+) over$/, "$1 زیادہ"],
  [/^(\d+) of the last (\d+) bills went over 200$/, "پچھلے $2 میں سے $1 بل 200 سے اوپر گئے"],
  [/^(Paid|Taken|Done|Bought): (.+)$/, "{1}: {2}"],
  [/^(\d+) of 200 units left$/, "200 میں سے $1 یونٹ باقی"],
  [/^(\d+) of 200 used$/, "200 میں سے $1 استعمال"],
  [/^(\d+) units over 200$/, "200 سے $1 یونٹ زیادہ"],
  [/^(\d+) over 200$/, "200 سے $1 زیادہ"],
  [/^Heading for (\d+) units$/, "اندازہ $1 یونٹ کا ہے"],
  [/^Use ([\d.]+) a day or less for (\d+) more days\.(?: You are using ([\d.]+)\.)?$/, "اگلے $2 دن روزانہ $1 یا کم استعمال کریں۔"],
  [/^Your reading day is due\. (-?\d+) units left\.$/, "ریڈنگ کا دن آ گیا۔ $1 یونٹ باقی۔"],
  [/^Counting from (\d+) on (.+)\.$/, "{2} کی ریڈنگ $1 سے گنتی۔"],
  [/^Read (\d{1,2} \w+)$/, "ریڈنگ {1}"],
  [/^Last (\d+) bills: none over 200$/, "پچھلے $1 بل: کوئی 200 سے اوپر نہیں"],
  [/^Last bill was not over 200$/, "پچھلا بل 200 سے اوپر نہیں تھا"],
  [/^(.+) bill due$/, "{1} بل کی تاریخ"],
  [/^(.+) (electricity|gas|water|internet) bill$/i, "$1 {2} کا بل"],
  [/^After (.+): (Rs [\d,]+)$/, "{1} کے بعد: $2"],
  [/^(.+) bill$/, "{1} کا بل"],
  [/^(.+) meter$/, "{1} میٹر"],
  [/^Refill (today|tomorrow|in \d+ days|\d+ days? late)$/, "{1} دوا خریدیں"],
  [/^Refill (.+)$/, "{1} خریدیں"],
  [/^Get the new (.+) bill$/, "{1} کا نیا بل منگوائیں"],
  [/^Remove (.+)\?$/, "{1} ہٹانا ہے؟"],
  [/^Delete (.+)\?$/, "{1} مٹانا ہے؟"],
  [/^Remove (.+)$/, "{1} ہٹائیں"],
  [/^Open (.+)$/, "{1} کھولیں"],
  [/^By (.+)$/, "{1} تک"],
  [/^After (.+)$/, "{1} کے بعد"],
  [/^due (.+)$/, "آخری تاریخ {1}"],
  [/^buy again by (.+), a few days before it ends$/, "{1} تک دوبارہ خریدیں"],
  [/^To check \((\d+)\)$/, "جانچنا ہے ($1)"],
  [/^Mark (.+) done$/, "{1} مکمل کریں"],
  [/^Mark (.+) not done$/, "{1} نامکمل کریں"],
  [/^Taken: (.+)$/, "کھا لی: $1"],
  [/^(\d{1,2}:\d\d) am$/, "صبح $1"],
  [/^(\d{1,2}:\d\d) pm$/, "شام $1"],
  [/^(.+) is due soon\.$/, "{1} کی تاریخ قریب ہے۔"],
  [/^(.+) needs a refill by (.+)\.$/, "$1 {2} تک دوبارہ خریدنی ہے۔"],
  [/^(.+) bill: (Rs [\d,]+)\. Due (.+)\.$/, "{1} بل: $2۔ آخری تاریخ {3}۔"],
  [/^([\d.]+) litres$/, "$1 لیٹر"],
  [/^([\d.]+) km per litre$/, "$1 کلومیٹر فی لیٹر"],
  [/^(Rs [\d,]+) per litre$/, "$1 فی لیٹر"],
  [/^(.+), this month$/, "$1، اس مہینے"],
  [/^(\d+) tablets$/, "$1 گولیاں"],
  [/^(Rs [\d,]+) still to pay$/, "$1 ابھی دینے ہیں"],
  [/^(Rs [\d,]+) (more|less) than (.+)$/, "{3} سے $1 {2}"],
  [/^more$/, "زیادہ"],
  [/^less$/, "کم"],
  [/^(Rs [\d,]+) unpaid$/, "$1 ادا نہیں ہوئے"],
  [/^Bills and costs, (.+)$/, "بل اور خرچے، {1}"],
  [/^(\d+)% (more|fewer) units than (.+)\.$/, "{3} سے $1% {2} یونٹ۔"],
  [/^fewer$/, "کم"],
  [/^Units, last (\d+) months$/, "پچھلے $1 مہینوں کے یونٹ"],
  [/^Nothing matches "(.+)"\.$/, "\"$1\" سے کچھ نہیں ملا۔"],
  [/^Check (\d+) things? the AI found$/, "اے آئی کی ملی ہوئی $1 چیزیں جانچیں"],
  [/^The meter cannot go down\. The last reading was (\d+)\.$/, "میٹر پیچھے نہیں جا سکتا۔ پچھلی ریڈنگ $1 تھی۔"],
  [/^The car's meter cannot go down\. It was (\d+) km before this\.$/, "گاڑی کا میٹر پیچھے نہیں جا سکتا۔ پہلے $1 کلومیٹر تھا۔"],
  [/^(.+) website did not respond\. Try again in a little while\.$/, "$1 کی ویب سائٹ نے جواب نہیں دیا۔ تھوڑی دیر بعد کوشش کریں۔"],
  [/^LifeSync cannot fetch (.+) bills by itself\. Check the bill on their website below, then add it here\.$/, "لائف سنک $1 کا بل خود نہیں لا سکتا۔ نیچے ان کی ویب سائٹ پر دیکھ کر یہاں درج کریں۔"],
  [/^(.+) will no longer be tracked\.$/, "$1 اب محفوظ فہرست میں نہیں رہے گا۔"],
];

export function toUrdu(text: string): string {
  const core = text.trim();
  if (!core || !/[A-Za-z]/.test(core)) return text;
  const found = phrase(core);
  return found === core ? text : text.replace(core, () => found);
}

function phrase(core: string): string {
  if (MONTHS[core]) return MONTHS[core];
  const capital = core.charAt(0).toUpperCase() + core.slice(1);
  if (MONTHS[capital]) return MONTHS[capital];
  if (URDU[core]) return URDU[core];
  if (!Object.keys(lower).length) for (const [en, ur] of Object.entries(URDU)) lower[en.toLowerCase()] = ur;
  for (const [pattern, into] of PATTERNS) {
    const m = pattern.exec(core);
    if (m) return into.replace(/\$(\d)|\{(\d)\}/g, (_, kept, turned) => (kept ? (m[Number(kept)] ?? "") : phrase(m[Number(turned)] ?? "")));
  }
  if (lower[core.toLowerCase()]) return lower[core.toLowerCase()];
  // "IESCO, Rs 4,200, due 5 Jan": translate each part.
  for (const [split, join] of [[". ", "۔ "], [", ", "، "], [" · ", " · "]]) {
    const parts = core.split(split);
    if (parts.length < 2) continue;
    const turned = parts.map(phrase);
    if (turned.some((p, i) => p !== parts[i])) return turned.join(join);
  }
  return core;
}
