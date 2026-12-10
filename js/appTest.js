/*
 * Test harness for app.html / js/appscript.js  (see AppTest.html).
 *
 * How it works
 *  - loadApp(scenario) loads the real app.html into the iframe, after adding a
 *    small script that replaces fetch(), alert() and the geolocation call.
 *  - The scenario says what every API call should answer:
 *        "text"   -> the call is sent to the Test API with this query string
 *        {object} -> the object is returned as the reply (a stub)
 *        "FAIL"   -> the network request fails
 *        [array]  -> one entry per call, the last one is repeated
 *  - The tests then click and type in the app and check what is on the screen.
 *  - The app saves the game in cookies, so every load starts by deleting them
 *    (unless the scenario says keepCookies, used to test "resume after reload").
 */

const TEST_API = "https://codecyprus.org/th/test-api/";
const frame = document.getElementById("app-frame");

// ---------- fixed replies (stubs) ------------------------------------------------
const START_OK = { status: "OK", session: "test-session", numOfQuestions: 5 };
const SCORE_OK = { status: "OK", completed: false, finished: false, player: "Tester", score: 20 };
const ANSWER_CORRECT = { status: "OK", correct: true, completed: false, message: "Well done.", scoreAdjustment: 10 };
const SKIP_OK = { status: "OK", completed: false, message: "Skipped", scoreAdjustment: -5 };
const LOCATION_OK = { status: "OK", message: "Added location" };

function hunts(count) {
    let list = [];
    for (let i = 0; i < count; i++) {
        list.push({ uuid: "hunt-" + i, name: "Hunt " + i, description: "Test hunt " + i,
            startsOn: Date.now() - 3600000, endsOn: Date.now() + 3600000 });
    }
    return { status: "OK", treasureHunts: list };
}

function question(type, extra) {
    return Object.assign({ status: "OK", completed: false, questionText: "Sample question", questionType: type,
        canBeSkipped: false, requiresLocation: false, numOfQuestions: 5, currentQuestionIndex: 2,
        correctScore: 10, wrongScore: -3, skipScore: -5 }, extra || {});
}

function leaderboard(names) {
    return { status: "OK", numOfPlayers: names.length, sorted: true, limit: 10, treasureHuntName: "Test",
        leaderboard: names.map((n, i) => ({ player: n, score: 100 - i * 10, completionTime: 0 })) };
}

const DEFAULTS = { list: hunts(3), start: START_OK, question: question("TEXT"), answer: ANSWER_CORRECT,
    score: SCORE_OK, skip: SKIP_OK, location: LOCATION_OK, leaderboard: leaderboard(["Ann", "Bob"]), geo: "granted" };

// ---------- loading and driving the app ---------------------------------------------
// this function is turned into text and runs INSIDE the iframe, before the app's own scripts
function installStubs(scenario, testApi) {
    window.__calls = [];
    window.__alerts = [];
    window.__counters = {};
    if (!scenario.keepCookies) {
        for (const name of ["session", "playerName", "gameEnd", "locationDenied"]) {
            document.cookie = name + "=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/";
        }
    }
    window.alert = message => window.__alerts.push(String(message));
    const realFetch = window.fetch.bind(window);
    window.fetch = function (url) {
        const match = String(url).match(/\/th\/api\/([a-z]+)\??(.*)$/);
        if (!match) return realFetch(url);
        const call = match[1];
        window.__calls.push({ call: call, query: match[2] });
        let reply = scenario[call];
        if (Array.isArray(reply)) {
            const n = window.__counters[call] || 0;
            window.__counters[call] = n + 1;
            reply = reply[Math.min(n, reply.length - 1)];
        }
        if (reply === "FAIL") return Promise.reject(new TypeError("Failed to fetch"));
        if (typeof reply === "string") return realFetch(testApi + call + "?" + reply);
        return Promise.resolve(new Response(JSON.stringify(reply)));
    };
    navigator.geolocation.getCurrentPosition = function (success, error) {
        if (scenario.geo === "denied") setTimeout(() => error({ code: 1, message: "User denied Geolocation" }), 0);
        else setTimeout(() => success({ coords: { latitude: 34.6841, longitude: 33.0379 } }), 0);
    };
}

let appHtml = null;

async function loadApp(scenario) {
    if (appHtml == null) appHtml = await (await fetch("app.html")).text();
    const full = Object.assign({}, DEFAULTS, scenario || {});
    const stub = "<base href='" + location.href + "'><script>(" + installStubs.toString() + ")(" +
        JSON.stringify(full) + "," + JSON.stringify(TEST_API) + ");<\/script>";
    await new Promise(resolve => {
        frame.onload = resolve;
        frame.srcdoc = appHtml.replace("<head>", "<head>" + stub);
    });
    await sleep(50);
}

const win = () => frame.contentWindow;
const el = id => frame.contentDocument.getElementById(id);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const shown = id => win().getComputedStyle(el(id)).display !== "none";
const text = id => el(id).textContent.trim();
const calls = name => win().__calls.filter(c => c.call === name);
const param = (call, name) => new URLSearchParams(call.query).get(name);
const cookie = name => (document.cookie.split("; ").find(c => c.startsWith(name + "=")) || "").slice(name.length + 1);

/** waits until the condition is true (or 4 seconds have passed) */
async function until(condition) {
    for (let i = 0; i < 80; i++) {
        try { if (condition()) return true; } catch (e) { /* not ready yet */ }
        await sleep(50);
    }
    return false;
}

/** select the first hunt, type a name and press "Start the Hunt" */
async function startGame(scenario, playerName) {
    await loadApp(scenario);
    await until(() => el("hunts_list").querySelector("button"));
    el("hunts_list").querySelector("button").click();
    el("player_name").value = playerName || "Tester";
    el("start-form").querySelector("input[type=submit]").click();
    await until(() => calls("start").length > 0);
    await sleep(300);
}

const ANSWER_SECTIONS = ["BOOLEAN", "MCQ", "INTEGER", "NUMERIC", "TEXT"];
const visibleSections = () => ANSWER_SECTIONS.filter(shown).join(",") || "none";

// ---------- the tests -------------------------------------------------------------------
// every test returns { expected, actual, pass }
const tests = [];
function test(unit, name, run) { tests.push({ unit, name, run }); }
const same = (expected, actual) => ({ expected, actual, pass: expected === actual });

// --- list of treasure hunts (Test API /list) ---
for (const count of [1, 10, 50]) {
    test("List", "Test API returns " + count + " treasure hunt(s)", async () => {
        await loadApp({ list: "number-of-ths=" + count });
        await until(() => calls("list").length > 0 && el("hunts_list").children.length >= count);
        return same(count + " buttons", el("hunts_list").querySelectorAll("button").length + " buttons");
    });
}
test("List", "50 hunts: every button can be reached by scrolling", async () => {
    await loadApp({ list: hunts(50) });
    await until(() => el("hunts_list").children.length === 50);
    const last = el("hunts_list").lastElementChild.querySelector("button");
    last.scrollIntoView();
    await sleep(100);
    const box = last.getBoundingClientRect();
    const reachable = box.height > 0 && box.top >= 0 && box.bottom <= win().innerHeight + 1;
    return same("last hunt visible after scrolling", reachable ? "last hunt visible after scrolling" : "last hunt cannot be scrolled into view");
});
test("List", "No treasure hunts available", async () => {
    await loadApp({ list: "number-of-ths=0" });
    await until(() => calls("list").length > 0);
    await sleep(400);
    const said = /no .*(hunt|available)|nothing|empty/i.test(el("hunt-list").textContent);
    return same("a message says that no hunts are available", said ? "a message says that no hunts are available" : "empty list, no message");
});
test("List", "List cannot be loaded (no internet)", async () => {
    await loadApp({ list: "FAIL" });
    await sleep(500);
    const told = shown("error-alert") || win().__alerts.length > 0;
    return same("the player sees an error message", told ? "the player sees an error message" : "nothing is shown (error only in the console)");
});
test("List", "Refresh does not duplicate the list", async () => {
    await loadApp({ list: hunts(3) });
    await until(() => el("hunts_list").children.length === 3);
    el("refresh").click();   // the app now reloads the whole page
    await sleep(600);
    await until(() => el("hunts_list") && el("hunts_list").children.length >= 3);
    await sleep(200);
    return same("3 buttons", el("hunts_list").querySelectorAll("button").length + " buttons");
});
test("List", "Hunt that starts in the future cannot be started", async () => {
    const list = hunts(1);
    list.treasureHunts[0].startsOn = Date.now() + 3600000;
    await loadApp({ list: list });
    await until(() => el("hunts_list").querySelector("button"));
    el("hunts_list").querySelector("button").click();
    const ok = !shown("hunt-start") && win().__alerts.length === 1;
    return same("message shown, name form stays hidden", ok ? "message shown, name form stays hidden" : "form shown: " + shown("hunt-start") + ", messages: " + win().__alerts.length);
});
test("List", "Selecting a hunt opens the name form", async () => {
    await loadApp();
    await until(() => el("hunts_list").querySelector("button"));
    el("hunts_list").querySelector("button").click();
    return same("form shown, list hidden", (shown("hunt-start") ? "form shown" : "form hidden") + ", " + (shown("hunt-list") ? "list shown" : "list hidden"));
});

// --- start (Test API /start errors) ---
const startErrors = {
    inactive: "The specified treasure hunt is not active right now.",
    empty: "The specified treasure hunt is empty (i.e. contains no questions).",
    player: "The specified playerName: Homer, is already in use (try a different one).",
    app: "Missing or empty parameter: app",
    unknown: "Could not find a treasure hunt for the specified id: 123"
};
for (const key in startErrors) {
    test("Start", "Test API error '" + key + "' is shown to the player", async () => {
        await startGame({ start: "player=" + key });
        await until(() => shown("error-alert"));
        return same(startErrors[key], shown("error-alert") ? text("error-message-text") : "no error message shown");
    });
}
test("Start", "After a start error the player can close the message and try another name", async () => {
    await startGame({ start: ["player=player", START_OK] });
    await until(() => shown("error-alert"));
    el("error-ok").click();
    el("player_name").value = "Tester2";
    el("start-form").querySelector("input[type=submit]").click();
    await until(() => shown("question"));
    return same("question shown", shown("question") && !shown("error-alert") ? "question shown" : "question not shown");
});
test("Start", "Request contains player, app and treasure-hunt-id", async () => {
    await startGame({}, "Tester");
    const c = calls("start")[0];
    return same("Tester / Lynx_Trail / hunt-0", param(c, "player") + " / " + param(c, "app") + " / " + param(c, "treasure-hunt-id"));
});
test("Start", "Player name with special characters: Tom & Jerry #1", async () => {
    await startGame({}, "Tom & Jerry #1");
    return same("Tom & Jerry #1", String(param(calls("start")[0], "player")));
});
test("Start", "Empty player name is not sent", async () => {
    await loadApp();
    await until(() => el("hunts_list").querySelector("button"));
    el("hunts_list").querySelector("button").click();
    el("start-form").querySelector("input[type=submit]").click();
    await sleep(300);
    return same("0 start requests", calls("start").length + " start requests");
});
test("Start", "Name made of spaces only is not sent", async () => {
    await startGame({}, "   ");
    return same("0 start requests", calls("start").length + " start requests");
});
test("Start", "Session is saved so the game survives a page reload", async () => {
    await startGame();
    await until(() => shown("question"));
    return same("session=test-session, playerName=Tester", "session=" + cookie("session") + ", playerName=" + cookie("playerName"));
});

// --- resume and restart (cookies) ---
test("Resume", "Reloading the page continues the saved game", async () => {
    await startGame();
    await until(() => shown("question"));
    await loadApp({ keepCookies: true });
    await until(() => calls("question").length > 0);
    await sleep(300);
    const q = calls("question")[0];
    return same("question for test-session, 0 list requests, list hidden",
        "question for " + (q ? param(q, "session") : "nobody") + ", " + calls("list").length + " list requests, list " + (shown("hunt-list") ? "shown" : "hidden"));
});
test("Resume", "Countdown continues from the saved end time", async () => {
    await startGame();
    await until(() => shown("question"));
    document.cookie = "gameEnd=" + (Date.now() + 10 * 60 * 1000) + ";path=/";   // pretend 10 minutes are left
    await loadApp({ keepCookies: true });
    await until(() => /Time Left/.test(text("time-left")));
    return same("Time Left: 0:09:5x", text("time-left").replace(/\d$/, "x"));
});
test("Resume", "Saved game whose session is no longer valid: error shown and cookies deleted", async () => {
    await startGame();
    await until(() => shown("question"));
    await loadApp({ keepCookies: true, question: { status: "ERROR", errorMessages: ["Unknown session. The specified session ID could not be found."] } });
    await until(() => shown("error-alert"));
    return same("error shown, session cookie deleted", (shown("error-alert") ? "error shown" : "no error") + ", session cookie " + (cookie("session") ? "kept" : "deleted"));
});
test("Resume", "After such an error the player can get back to the list of hunts", async () => {
    await startGame();
    await until(() => shown("question"));
    await loadApp({ keepCookies: true, question: { status: "ERROR", errorMessages: ["Unknown session."] } });
    await until(() => shown("error-alert"));
    el("error-ok").click();
    await sleep(300);
    const way = shown("hunt-list") && el("hunts_list").children.length > 0;
    return same("list of hunts shown after closing the message", way ? "list of hunts shown after closing the message" : "empty page, the player has to reload by hand");
});
test("Resume", "Location refusal is remembered after a reload", async () => {
    await startGame({ geo: "denied" });
    await until(() => cookie("locationDenied") === "true");
    await loadApp({ keepCookies: true, geo: "denied", question: question("TEXT", { requiresLocation: true, canBeSkipped: true }) });
    await until(() => calls("question").length > 0);
    await sleep(500);
    return same("answer hidden, Skip available", (shown("TEXT") ? "answer shown" : "answer hidden") + ", Skip " + (shown("skip") ? "available" : "hidden"));
});
test("Resume", "Finishing the hunt deletes the saved game", async () => {
    await startGame({ question: [question("TEXT"), { status: "OK", completed: true }] });
    await until(() => shown("TEXT"));
    el("answerTEXT").value = "x";
    el("submitTEXT").click();
    await until(() => shown("leaderboard"));
    return same("session cookie deleted", "session cookie " + (cookie("session") ? "kept" : "deleted"));
});
test("Restart", "Restart asks for confirmation; Cancel keeps the game", async () => {
    await startGame();
    await until(() => shown("question"));
    let asked = 0;
    win().confirm = () => { asked++; return false; };
    el("restart-button").click();
    return same("asked once, game kept", "asked " + (asked === 1 ? "once" : asked + " times") + ", game " + (cookie("session") && shown("question") ? "kept" : "lost"));
});
test("Restart", "Restart confirmed: saved game deleted", async () => {
    await startGame();
    await until(() => shown("question"));
    win().confirm = () => true;
    win().addEventListener("beforeunload", () => {});
    el("restart-button").click();
    const result = same("session cookie deleted", "session cookie " + (cookie("session") ? "kept" : "deleted"));
    await sleep(300);
    return result;
});
test("Restart", "Restart is not offered before a game has started", async () => {
    await loadApp();
    await until(() => el("hunts_list").querySelector("button"));
    const box = el("restart-button").getBoundingClientRect();
    return same("Restart hidden", box.height > 0 ? "Restart visible" : "Restart hidden");
});

// --- question (Test API /question) ---
for (const type of ANSWER_SECTIONS) {
    test("Question", "Test API question of type " + type, async () => {
        await startGame({ question: "question-type=" + type });
        await until(() => shown("question"));
        return same(type, visibleSections());
    });
}
test("Question", "Question that can be skipped shows the Skip button", async () => {
    await startGame({ question: "question-type=TEXT&can-be-skipped" });
    await until(() => shown("question"));
    return same("Skip shown", shown("skip") ? "Skip shown" : "Skip hidden");
});
test("Question", "Question that cannot be skipped hides the Skip button", async () => {
    await startGame({ question: "question-type=TEXT" });
    await until(() => shown("question"));
    return same("Skip hidden", shown("skip") ? "Skip shown" : "Skip hidden");
});
test("Question", "Number of questions comes from the question reply (start said 5, question says 7)", async () => {
    await startGame({ question: question("TEXT", { numOfQuestions: 7 }) });
    await until(() => shown("question"));
    return same("3 of 7 Questions", text("questions-left"));
});
test("Question", "Progress text for question index 2 of 5", async () => {
    await startGame({ question: question("TEXT") });
    await until(() => shown("question"));
    return same("3 of 5 Questions", text("questions-left"));
});
test("Question", "Question text containing HTML is displayed as HTML", async () => {
    await startGame({ question: question("TEXT", { questionText: "Find the <b id='bold-word'>statue</b>" }) });
    await until(() => shown("question"));
    return same("Find the statue", text("question-text") + (el("bold-word") ? "" : " (HTML not rendered)"));
});
test("Question", "Unknown question type does not leave the player stuck", async () => {
    await startGame({ question: question("PICTURE") });
    await sleep(500);
    const told = shown("error-alert") || win().__alerts.length > 0;
    return same("the player sees a message", told ? "the player sees a message" : "question without any answer input and no message");
});
test("Question", "Session error (e.g. expired) is shown to the player", async () => {
    await startGame({ question: { status: "ERROR", errorMessages: ["Unknown session. The specified session ID could not be found."] } });
    await until(() => shown("error-alert"));
    return same("Unknown session. The specified session ID could not be found.", shown("error-alert") ? text("error-message-text") : "no error message shown");
});
test("Question", "Countdown starts at 2 hours", async () => {
    await startGame();
    await until(() => /Time Left/.test(text("time-left")));
    return same("Time Left: 1:59:5x", text("time-left").replace(/\d$/, "x"));
});
test("Question", "Time left is visible as soon as the question appears", async () => {
    await startGame();
    await until(() => shown("question"));
    const first = text("time-left");
    return same("time shown immediately", first !== "" ? "time shown immediately" : "empty until the first second has passed");
});

// --- score (Test API /score) ---
for (const score of [42, 0, -22]) {
    test("Score", "Test API score " + score, async () => {
        await startGame({ score: "score=" + score });
        await until(() => shown("player-score"));
        return same("Score: " + score, text("score"));
    });
}

// --- answer (Test API /answer) ---
async function answerText(scenario, value) {
    await startGame(Object.assign({ question: question("TEXT") }, scenario));
    await until(() => shown("TEXT"));
    el("answerTEXT").value = value;
    el("submitTEXT").click();
    await sleep(600);
}
// the app marks the chosen answer for 1.2 seconds: green outline = correct, red = wrong
const feedback = id => el(id).classList.contains("answer-correct") ? "green outline (correct)" :
    el(id).classList.contains("answer-wrong") ? "red highlight (wrong)" : "no feedback";
test("Answer", "Test API correct answer", async () => {
    await answerText({ answer: "correct" }, "nicosia");
    return same("green outline (correct)", feedback("answerTEXT"));
});
test("Answer", "Test API wrong answer", async () => {
    await answerText({ answer: "" }, "nicosia");
    return same("red highlight (wrong)", feedback("answerTEXT"));
});
test("Answer", "Feedback is removed before the next question", async () => {
    await answerText({ answer: "correct" }, "nicosia");
    await until(() => calls("question").length === 2);
    return same("no feedback", feedback("answerTEXT"));
});
test("Answer", "Feedback on a True / False button", async () => {
    await startGame({ question: question("BOOLEAN"), answer: Object.assign({}, ANSWER_CORRECT, { correct: false }) });
    await until(() => shown("BOOLEAN"));
    el("bool-option-true").click();
    await sleep(500);
    return same("red highlight (wrong)", feedback("bool-option-true"));
});
test("Answer", "Test API expired session", async () => {
    await answerText({ answer: "expired" }, "nicosia");
    return same("error message shown", shown("error-alert") ? "error message shown" : "no error message shown");
});
test("Answer", "Next question is requested after an answer", async () => {
    await answerText({}, "nicosia");
    await until(() => calls("question").length === 2);
    return same("2 question requests", calls("question").length + " question requests");
});
test("Answer", "Answer field is cleared for the next question", async () => {
    await answerText({}, "nicosia");
    await until(() => calls("question").length === 2);
    return same("\"\"", "\"" + el("answerTEXT").value + "\"");
});
test("Answer", "Request contains session and answer", async () => {
    await answerText({}, "Nicosia");
    const c = calls("answer")[0];
    return same("test-session / nicosia", param(c, "session") + " / " + param(c, "answer"));
});
test("Answer", "Text answer with special characters: fish & chips + 1", async () => {
    await answerText({}, "fish & chips + 1");
    return same("fish & chips + 1", String(param(calls("answer")[0], "answer")));
});
test("Answer", "Empty text answer is not sent", async () => {
    await answerText({}, "");
    return same("0 answer requests", calls("answer").length + " answer requests");
});
test("Answer", "Integer question: letters are not sent", async () => {
    await startGame({ question: question("INTEGER") });
    await until(() => shown("INTEGER"));
    el("answerINTEGER").value = "abc";
    el("submitINTEGER").click();
    await sleep(400);
    return same("0 answer requests", calls("answer").length + " answer requests");
});
test("Answer", "Integer question: decimal 3.5 is not sent", async () => {
    await startGame({ question: question("INTEGER") });
    await until(() => shown("INTEGER"));
    el("answerINTEGER").value = "3.5";
    el("submitINTEGER").click();
    await sleep(400);
    return same("0 answer requests", calls("answer").length + " answer requests");
});
test("Answer", "Integer question: 42 is sent", async () => {
    await startGame({ question: question("INTEGER") });
    await until(() => shown("INTEGER"));
    el("answerINTEGER").value = "42";
    el("submitINTEGER").click();
    await sleep(400);
    return same("42", calls("answer").length ? String(param(calls("answer")[0], "answer")) : "not sent");
});
test("Answer", "Numeric question: 3.14 is sent", async () => {
    await startGame({ question: question("NUMERIC") });
    await until(() => shown("NUMERIC"));
    el("answerNUMERIC").value = "3.14";
    el("submitNUMERIC").click();
    await sleep(400);
    return same("3.14", calls("answer").length ? String(param(calls("answer")[0], "answer")) : "not sent");
});
test("Answer", "True / False buttons send true / false", async () => {
    await startGame({ question: question("BOOLEAN") });
    await until(() => shown("BOOLEAN"));
    el("bool-option-false").click();
    await sleep(400);
    return same("false", String(param(calls("answer")[0], "answer")));
});
test("Answer", "Multiple-choice buttons send A, B, C, D", async () => {
    let sent = [];
    for (const letter of ["a", "b", "c", "d"]) {
        await startGame({ question: question("MCQ") });
        await until(() => shown("MCQ"));
        el("mcq-option-" + letter).click();
        await sleep(300);
        sent.push(param(calls("answer")[0], "answer"));
    }
    return same("A,B,C,D", sent.join(","));
});
test("Answer", "Double tap on an answer button sends one answer", async () => {
    await startGame({ question: question("BOOLEAN") });
    await until(() => shown("BOOLEAN"));
    el("bool-option-true").click();
    el("bool-option-true").click();
    await sleep(500);
    el("bool-option-false").click();   // a third tap while the feedback is still shown
    await sleep(300);
    return same("1 answer request", calls("answer").length + " answer request" + (calls("answer").length === 1 ? "" : "s"));
});

// --- skip (stub) ---
test("Skip", "Skip loads the next question", async () => {
    await startGame({ question: question("TEXT", { canBeSkipped: true }) });
    await until(() => shown("skip"));
    win().confirm = () => true;
    el("skip-button").click();
    await until(() => calls("question").length === 2);
    return same("1 skip, 2 question requests", calls("skip").length + " skip, " + calls("question").length + " question requests");
});
test("Skip", "Skipping the last question ends the game", async () => {
    await startGame({ question: question("TEXT", { canBeSkipped: true }), skip: Object.assign({}, SKIP_OK, { completed: true }) });
    await until(() => shown("skip"));
    win().confirm = () => true;
    el("skip-button").click();
    await until(() => shown("leaderboard"));
    return same("leaderboard shown", shown("leaderboard") ? "leaderboard shown" : "leaderboard not shown");
});

// --- location (stub) ---
test("Location", "Location is sent when the game starts", async () => {
    await startGame();
    await until(() => calls("location").length > 0);
    const c = calls("location")[0];
    return same("34.6841 / 33.0379", c ? param(c, "latitude") + " / " + param(c, "longitude") : "no location request");
});
test("Location", "Location question with location denied, can be skipped", async () => {
    await startGame({ geo: "denied", question: question("TEXT", { requiresLocation: true, canBeSkipped: true }) });
    await until(() => shown("error-alert"));
    await sleep(300);
    const ok = shown("error-alert") && !shown("TEXT") && shown("skip");
    return same("message shown, answer hidden, Skip available", ok ? "message shown, answer hidden, Skip available" :
        "message: " + shown("error-alert") + ", answer shown: " + shown("TEXT") + ", skip: " + shown("skip"));
});
test("Location", "Location denied, then a normal question can still be answered", async () => {
    await startGame({ geo: "denied", question: question("TEXT") });
    await until(() => shown("question"));
    await sleep(300);
    return same("TEXT", visibleSections());
});

// --- end of game and leaderboard (Test API /leaderboard) ---
for (const size of [0, 5, 10]) {
    test("Leaderboard", "Test API leaderboard with " + size + " player(s)", async () => {
        await startGame({ question: "completed", leaderboard: "sorted&size=" + size });
        await until(() => shown("leaderboard") && el("leaderboard-list").children.length >= size);
        return same(size + " rows", el("leaderboard-list").children.length + " rows");
    });
}
test("Leaderboard", "Request asks for a sorted top 10 of this session", async () => {
    await startGame({ question: "completed" });
    await until(() => calls("leaderboard").length > 0);
    const c = calls("leaderboard")[0];
    return same("test-session / sorted / 10", param(c, "session") + " / " + (param(c, "sorted") !== null ? "sorted" : "not sorted") + " / " + param(c, "limit"));
});
test("Leaderboard", "Current player is highlighted", async () => {
    await startGame({ question: "completed", leaderboard: leaderboard(["Ann", "Tester", "Bob"]) }, "Tester");
    await until(() => shown("leaderboard"));
    const mine = el("leaderboard-list").querySelectorAll(".leaderboard-me");
    return same("1 highlighted row: Tester - 90", mine.length + " highlighted row" + (mine.length ? ": " + mine[0].textContent : "s"));
});
test("Leaderboard", "Player name containing HTML is shown as text", async () => {
    await startGame({ question: "completed", leaderboard: leaderboard(["<img src=x id='injected'>"]) });
    await until(() => shown("leaderboard"));
    return same("shown as text", el("injected") ? "HTML was inserted into the page" : "shown as text");
});
test("Leaderboard", "Leaderboard can be opened while playing", async () => {
    await startGame();
    await until(() => shown("question"));
    const links = Array.from(frame.contentDocument.querySelectorAll("a, button"))
        .filter(e => /leaderboard/i.test(e.textContent + e.id + (e.getAttribute("href") || "")) && e.getBoundingClientRect().height > 0);
    return same("a visible Leaderboard link or button", links.length ? "a visible Leaderboard link or button" : "no Leaderboard link during the game");
});
test("End", "Completed hunt shows the final score and hides the answer inputs", async () => {
    await startGame({ question: "completed", score: "score=55" });
    await until(() => /final score/i.test(text("question-text")));
    return same("Hunt complete! Your final score: 55 / none", text("question-text") + " / " + visibleSections());
});
test("End", "Play again link is offered", async () => {
    await startGame({ question: "completed" });
    await until(() => shown("leaderboard"));
    const link = frame.contentDocument.querySelector(".button-play-again");
    return same("app.html", link ? link.getAttribute("href") : "no link");
});

// --- help ---
test("Help", "Help opens and closes", async () => {
    await loadApp();
    el("button-help").click();
    const opened = shown("help");
    el("close-help").click();
    return same("opened, then closed", (opened ? "opened" : "not opened") + ", then " + (shown("help") ? "still open" : "closed"));
});

// ---------- running and reporting ------------------------------------------------------
function escapeHtml(value) {
    return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function runAll() {
    const table = document.getElementById("test-results-table");
    const summary = document.getElementById("summary");
    // the harness reads app.html with fetch(), which browsers block for pages opened as files
    if (location.protocol === "file:") {
        summary.textContent = "This page was opened as a file, so the tests cannot run. Open it through a web server " +
            "(for example VS Code Live Server, or 'python -m http.server' in the project folder) and try again.";
        return;
    }
    document.getElementById("run").disabled = true;
    while (table.rows.length > 1) table.deleteRow(1);
    let passed = 0;

    for (let i = 0; i < tests.length; i++) {
        summary.textContent = "Running test " + (i + 1) + " of " + tests.length + "…";
        let result;
        try {
            result = await tests[i].run();
        } catch (error) {
            result = { expected: "test runs", actual: "harness error: " + error.message, pass: false };
        }
        if (result.pass) passed++;
        const row = table.insertRow();
        if (!result.pass) row.className = "fail";
        row.innerHTML = "<td>" + (i + 1) + "</td><td>" + tests[i].unit + "</td><td>" + escapeHtml(tests[i].name) + "</td>" +
            "<td>" + escapeHtml(result.expected) + "</td><td>" + escapeHtml(result.actual) + "</td>" +
            "<td><img src='" + (result.pass ? "images/correct.png" : "images/wrong.png") + "' alt='" + (result.pass ? "Passed" : "Failed") + "'/></td>";
    }

    summary.textContent = passed + " of " + tests.length + " tests passed, " + (tests.length - passed) + " failed";
    document.getElementById("run").disabled = false;
}

document.getElementById("run").addEventListener("click", runAll);
