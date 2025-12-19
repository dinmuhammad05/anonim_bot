import TelegramBot from "node-telegram-bot-api";
import config from "./config.js";
import fs from "fs";
import dns from 'node:dns';

// Tarmoq xatolarini (AggregateError) oldini olish
dns.setDefaultResultOrder('ipv4first');

const bot = new TelegramBot(config.TOKEN, {
    polling: { interval: 200, autoStart: true, params: { timeout: 50 } },
});

const SUPER_ADMIN = String(config.ADMIN_ID);
const DATABASE_FILE = "./database.json";

// Ma'lumotlarni yuklash
const loadData = () => {
    if (!fs.existsSync(DATABASE_FILE)) {
        const initialData = { 
            admins: [], 
            lastRequestId: 0, 
            activeRequests: {},
            aboutText: { uz: "", tj: "" },
            contactText: { uz: "", tj: "" },
            userLanguages: {}
        };
        fs.writeFileSync(DATABASE_FILE, JSON.stringify(initialData, null, 2));
        return initialData;
    }
    const data = JSON.parse(fs.readFileSync(DATABASE_FILE));
    if (!data.userLanguages) data.userLanguages = {};
    if (!data.activeRequests) data.activeRequests = {};
    return data;
};

const saveData = (data) => fs.writeFileSync(DATABASE_FILE, JSON.stringify(data, null, 2));

let db = loadData();
let userStates = {};

// ================= TEXTS =================
const texts = {
    uz: {
        START: `💊 *Apteka Anonim Murojaat Bot*\n\nSiz bu yerda anonim tarzda savol yo'llashingiz mumkin.`,
        MENU: [["🏥 Apteka haqida", "📞 Aloqa"], ["📝 Shikoyat / Taklif yuborish"], ["🌐 Tilni o'zgartirish"]],
        FEEDBACK_ASK: "📝 Iltimos, murojaatingizni yozing.",
        FEEDBACK_OK: "✅ Murojaatingiz qabul qilindi. ID: #",
        ANSWER: "💬 *Aptekadan javob:*",
        EMPTY_INFO: "⚠️ Ma'lumot hali kiritilmagan.",
        CHANGE_LANG: "🌐 Tilni tanlang",
    },
    tj: {
        START: `💊 *Боти муроҷиати махфии дорухона*\n\nШумо метавонед махфӣ савол фиристед.`,
        MENU: [["🏥 Дар бораи дорухона", "📞 Тамос"], ["📝 Шикоят / Пешниҳод"], ["🌐 Забонро иваз кардан"]],
        FEEDBACK_ASK: "📝 Лутфан муроҷиати худро нависед.",
        FEEDBACK_OK: "✅ Муроҷиат қабул шуд. ID: #",
        ANSWER: "💬 *Ҷавоби дорухона:*",
        EMPTY_INFO: "⚠️ Маълумот ҳоло ворид нашудааст.",
        CHANGE_LANG: "🌐 Забонро интихоб кунед",
    },
};

const t = (lang) => texts[lang] || texts.uz;
const isAdmin = (chatId) => chatId === SUPER_ADMIN || db.admins.includes(String(chatId));

const sendToAllAdmins = (message) => {
    const allAdmins = [...new Set([SUPER_ADMIN, ...db.admins])];
    allAdmins.forEach(id => {
        bot.sendMessage(id, message, { parse_mode: "Markdown" }).catch(() => {});
    });
};

// ================= START =================
bot.onText(/\/start/, (msg) => {
    bot.sendMessage(msg.chat.id, "🌐 Tilni tanlang / Забонро интихоб кунед", {
        reply_markup: {
            inline_keyboard: [[{ text: "🇺🇿 O'zbek", callback_data: "lang_uz" }, { text: "🇹🇯 Тоҷикӣ", callback_data: "lang_tj" }]]
        }
    });
});

bot.on("callback_query", async (query) => {
    const chatId = query.message.chat.id;
    const lang = query.data.replace("lang_", "");
    db.userLanguages[chatId] = lang;
    saveData(db);
    await bot.deleteMessage(chatId, query.message.message_id).catch(() => {});
    bot.sendMessage(chatId, t(lang).START, {
        parse_mode: "Markdown",
        reply_markup: { keyboard: t(lang).MENU, resize_keyboard: true }
    });
});

// ================= MESSAGE HANDLING =================
bot.on("message", (msg) => {
    const chatId = String(msg.chat.id);
    const text = msg.text;

    if (!text || text.startsWith("/")) return;

    const lang = db.userLanguages[chatId] || "uz";

    
    const adminAnswerMatch = text.match(/^(\d+)\s+(.+)/s);
    
    if (isAdmin(chatId) && adminAnswerMatch) {
        const reqId = adminAnswerMatch[1];
        const answer = adminAnswerMatch[2];
        
        const request = db.activeRequests[reqId];

        if (request) {
            return bot.sendMessage(request.userId, `${t(request.lang).ANSWER}\n\n${answer}`, { parse_mode: "Markdown" })
                .then(() => {
                    bot.sendMessage(chatId, `✅ Javob yuborildi (#${reqId})`);
                    delete db.activeRequests[reqId];
                    saveData(db);
                })
                .catch((err) => {
                    console.error(`Xato:`, err);
                    bot.sendMessage(chatId, `❌ Yuborishda xato: ${err.message}`);
                });
        } else {
            return bot.sendMessage(chatId, `❌ #${reqId} raqamli murojaat topilmadi.\n\nAktiv murojaatlar: ${Object.keys(db.activeRequests).join(', ') || 'Yo\'q'}`);
        }
    }

    // --- 2. MENYU TUGMALARI ---
    if (text === "🏥 Apteka haqida" || text === "🏥 Дар бораи дорухона") {
        return bot.sendMessage(chatId, db.aboutText[lang] || t(lang).EMPTY_INFO, { parse_mode: "Markdown" });
    }
    if (text === "📞 Aloqa" || text === "📞 Тамос") {
        return bot.sendMessage(chatId, db.contactText[lang] || t(lang).EMPTY_INFO, { parse_mode: "Markdown" });
    }
    if (text === "🌐 Tilni o'zgartirish" || text === "🌐 Забонро иваз кардан") {
        return bot.sendMessage(chatId, t(lang).CHANGE_LANG, {
            reply_markup: { inline_keyboard: [[{ text: "🇺🇿 O'zbek", callback_data: "lang_uz" }, { text: "🇹🇯 Тоҷикӣ", callback_data: "lang_tj" }]] }
        });
    }
    if (text === "📝 Shikoyat / Taklif yuborish" || text === "📝 Шикоят / Пешниҳод") {
        userStates[chatId] = "waiting_msg";
        return bot.sendMessage(chatId, t(lang).FEEDBACK_ASK);
    }

    // --- 3. FOYDALANUVCHI SAVOLI ---
    // Admin bo'lsa va "waiting_msg" holatida bo'lmasa, RETURN qilish
    if (isAdmin(chatId) && userStates[chatId] !== "waiting_msg") {
        return; // Admin oddiy xabar yozsa, e'tibor bermaslik
    }

    // Oddiy foydalanuvchi yoki admin "waiting_msg" holatida
    db.lastRequestId++;
    const currentId = db.lastRequestId;
    db.activeRequests[currentId] = { userId: chatId, lang: lang };
    saveData(db);

    const name = msg.from.first_name || "Noma'lum";
    const username = msg.from.username ? `@${msg.from.username}` : "yo'q";

    bot.sendMessage(chatId, t(lang).FEEDBACK_OK + currentId);
    
    const adminMsg = `📩 *Yangi murojaat (#${currentId})*\n\n👤 *Kimdan:* ${name} (${username})\n📝 *Matn:* ${text}\n\n❗️ Javob berish uchun:\n\`${currentId} javobingiz\``;
    
    sendToAllAdmins(adminMsg);
    userStates[chatId] = null;
});

// Admin uchun qo'shimcha buyruqlar (Settings)
bot.onText(/\/set_about (uz|tj) (.+)/s, (msg, match) => {
    if (!isAdmin(String(msg.chat.id))) return;
    db.aboutText[match[1]] = match[2];
    saveData(db);
    bot.sendMessage(msg.chat.id, `✅ Saqlandi.`);
});

bot.onText(/\/set_contact (uz|tj) (.+)/s, (msg, match) => {
    if (!isAdmin(String(msg.chat.id))) return;
    db.contactText[match[1]] = match[2];
    saveData(db);
    bot.sendMessage(msg.chat.id, `✅ Saqlandi.`);
});

bot.onText(/\/add_admin (\d+)/, async (msg, match) => {
    if (String(msg.chat.id) !== SUPER_ADMIN) return;
    if (!db.admins.includes(match[1])) {
        db.admins.push(match[1]);
        saveData(db);
        
        // Yangi adminga buyruqlarni ko'rsatish
        await bot.setMyCommands([
            { command: 'start', description: 'Botni ishga tushirish' },
            { command: 'requests', description: 'Aktiv murojaatlar' },
            { command: 'set_about', description: 'Apteka haqida matn (uz/tj)' },
            { command: 'set_contact', description: 'Aloqa matni (uz/tj)' }
        ], { scope: { type: 'chat', chat_id: match[1] } }).catch(() => {});
        
        bot.sendMessage(msg.chat.id, `✅ Admin qo'shildi: ${match[1]}`);
    } else {
        bot.sendMessage(msg.chat.id, `⚠️ Bu foydalanuvchi allaqachon admin.`);
    }
});

// Aktiv murojaatlarni ko'rish
bot.onText(/\/requests/, (msg) => {
    if (!isAdmin(String(msg.chat.id))) return;
    
    const activeIds = Object.keys(db.activeRequests);
    if (activeIds.length === 0) {
        return bot.sendMessage(msg.chat.id, "✅ Hozirda aktiv murojaatlar yo'q.");
    }
    
    const list = activeIds.map(id => `#${id}`).join(", ");
    bot.sendMessage(msg.chat.id, `📋 *Aktiv murojaatlar:*\n${list}`, { parse_mode: "Markdown" });
});

// Buyruqlarni sozlash
const setupCommands = async () => {
    try {
        // Oddiy foydalanuvchilar uchun
        await bot.setMyCommands([
            { command: 'start', description: 'Botni ishga tushirish' }
        ]);

        // Super Admin uchun
        await bot.setMyCommands([
            { command: 'start', description: 'Botni ishga tushirish' },
            { command: 'requests', description: 'Aktiv murojaatlar' },
            { command: 'set_about', description: 'Apteka haqida matn (uz/tj)' },
            { command: 'set_contact', description: 'Aloqa matni (uz/tj)' },
            { command: 'add_admin', description: 'Admin qo\'shish (ID)' }
        ], { scope: { type: 'chat', chat_id: SUPER_ADMIN } });

        // Barcha adminlar uchun
        for (const adminId of db.admins) {
            await bot.setMyCommands([
                { command: 'start', description: 'Botni ishga tushirish' },
                { command: 'requests', description: 'Aktiv murojaatlar' },
                { command: 'set_about', description: 'Apteka haqida matn (uz/tj)' },
                { command: 'set_contact', description: 'Aloqa matni (uz/tj)' }
            ], { scope: { type: 'chat', chat_id: adminId } });
        }

        console.log('✅ Buyruqlar sozlandi');
    } catch (err) {
        console.log('⚠️ Buyruqlar sozlashda xato:', err.message);
    }
};

setupCommands();

process.on('unhandledRejection', (err) => console.log('Unhandled Rejection:', err.message));
bot.on('polling_error', (err) => { if(err.code !== 'EFATAL') console.log('Polling Error:', err.code); });

console.log("🚀 Bot ishga tushdi. Admin javob berish: 'ID Matn'");