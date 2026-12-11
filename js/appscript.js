//refresh the page with available treasure hunts
const refreshButton = document.getElementById("refresh");
refreshButton.addEventListener("click", function() {
    location.reload();
});

//hide error message
document.getElementById("error-ok").addEventListener("click", () => {
    document.getElementById("error-alert").style.display = "none";
})

//variables for the START
let appName = "Lynx_Trail";
let playerName = "";

//variables for the game
let treasureHuntsArray = [];
let challengesList = document.getElementById("hunts_list");
let selectedChallengeID = "";

let session = "";
let numOfQuestions = 0;
let currentQuestionIndex = 0;

let questionType = "";
let questionText = "";

let playerScore = 0;
let correctScore = 0;
let wrongScore = 0;
let skipScore = 0;
let scoreDisplay = document.getElementById("score");

let canBeSkipped = false;
let requiresLocation = false;

let treasureHuntAnswer = "";

//location
let longitude = 0;
let latitude = 0;
let locationDenied = false;
let locationTimer = 0;

// Cookies
function setCookie(cookieName, cookieValue, expireDays) {
    let date = new Date();
    date.setTime(date.getTime() + (expireDays * 24 * 60 * 60 * 1000));
    let expires = "expires=" + date.toUTCString();
    document.cookie = cookieName + "=" + cookieValue + ";" + expires + ";path=/";
}

function getCookie(cookieName) {
    let name = cookieName + "=";
    let decodedCookie = decodeURIComponent(document.cookie);
    let cookies = decodedCookie.split(';');
    for (let i = 0; i < cookies.length; i++) {
        let c = cookies[i];
        while (c.charAt(0) == ' ') {
            c = c.substring(1);
        }
        if (c.indexOf(name) == 0) {
            return c.substring(name.length, c.length);
        }
    }
    return "";
}

function getChallenges() {
    fetch("https://codecyprus.org/th/api/list")
        .then(response => response.json()) //Parse JSON text to JavaScript object
        .then(jsonObject => {
            console.log(jsonObject);
            treasureHuntsArray = jsonObject.treasureHunts;

            for (let i = 0; i < treasureHuntsArray.length; i++) {

                //create line in the list
                let listItem = document.createElement("li");
                listItem.style.listStyleType = 'none';


                let startTime = treasureHuntsArray[i].startsOn;
                let timeNow = Date.now();
                let startsLater = false;

                if (startTime > timeNow) {
                    startsLater = true;
                }

                //create the button in the list to select the treasure hunt
                let listButton = document.createElement("button");
                listButton.innerHTML = `
                <h2>${treasureHuntsArray[i].name}</h2>
                <small>${treasureHuntsArray[i].description}</small>`;

                //select the treasure hunt and then open the form
                let treasureHuntID = treasureHuntsArray[i].uuid;

                if (startsLater) {
                    listButton.addEventListener("click", () => {
                        alert(`The selected treasure hunt is not active right now. Please try again later.`)
                    });
                }
                else {
                    //select the treasure hunt and then open the form
                    listButton.addEventListener("click", () => {
                        document.getElementById("hunt-start").style.display = "block";
                        document.getElementById("hunt-list").style.display = "none";
                        document.getElementById("refresh").style.display = "none";

                        selectedChallengeID = treasureHuntID;
                    });
                }

                listItem.appendChild(listButton);
                challengesList.appendChild(listItem);
            }
        });
}

//save the player name
let startForm = document.getElementById("start-form");
startForm.addEventListener("submit", (e) => {
    e.preventDefault();
    playerName = document.getElementById("player_name").value;

    startChallenge(selectedChallengeID);
})

//countdown for the game
let timeLeft = 120 * 60; //120 min in seconds
let countdown = 0;

function startCountdown() {

    console.log("countdown started");

    countdown = setInterval(function () {

        timeLeft--;

        let hour = Math.floor(timeLeft / 3600)
        let min = Math.floor((timeLeft % 3600) / 60);
        let sec = timeLeft % 60;

        document.getElementById("time-left").textContent = "Time Left: " + String(hour) + ":" +
            String(min).padStart(2, "0") + ":" + String(sec).padStart(2, "0");

        if (timeLeft <= 0) {
            clearInterval(countdown);
            gameOver();
        }
    }, 1000)
}


async function startChallenge(selectedChallengeID) {

    let url_start = "https://codecyprus.org/th/api/start?player=" + playerName + "&app=" +
        appName + "&treasure-hunt-id=" + selectedChallengeID;

    try {
        const response = await fetch(url_start);
        const treasureHuntGame = await response.json();

        if (treasureHuntGame.status === "OK") {

            session = treasureHuntGame.session;
            numOfQuestions = treasureHuntGame.numOfQuestions;

            //save the game in cookies for 2 hour (2/24 of a day)
            setCookie("session", session, 2/24);
            setCookie("playerName", playerName, 2/24);
            setCookie("gameEnd", Date.now() + timeLeft * 1000, 2/24);

            startCountdown(); //start countdown for the game
            locationUpdate(); // start sending the location
            await getQuestion();
        }
        else {
            console.log("Error: ", treasureHuntGame.errorMessages);
            document.getElementById("error-message-text").textContent = treasureHuntGame.errorMessages;
            document.getElementById("error-alert").style.display = "block";
        }

    }
    catch (error) {
        console.log("Error: ", error);
    }
}

async function getQuestion() {

    console.log("get question started");

    let url_question = "https://codecyprus.org/th/api/question?session=" + session;

    try {
        const response = await fetch(url_question);
        const treasureHuntQuestion = await response.json();

        console.log(treasureHuntQuestion);

        if (treasureHuntQuestion.status === "OK") {

            // the player answered all questions
            if (treasureHuntQuestion.completed === true) {
                gameOver();
                return;
            }

            //display the question
            document.getElementById("question").style.display = "block";
            questionText = document.getElementById("question-text");
            questionText.innerHTML = treasureHuntQuestion.questionText;

            //hide all questions types
            document.getElementById("BOOLEAN").style.display = "none";
            document.getElementById("MCQ").style.display = "none";
            document.getElementById("INTEGER").style.display = "none";
            document.getElementById("NUMERIC").style.display = "none";
            document.getElementById("TEXT").style.display = "none";

            //display the HTML for current question type
            questionType = treasureHuntQuestion.questionType;
            document.getElementById(questionType).style.display = "block";

            //display the bottom block and hide the start form
            document.getElementById("bottom-block").style.display = "flex";
            document.getElementById("hunt-start").style.display = "none";

            //question number
            currentQuestionIndex = treasureHuntQuestion.currentQuestionIndex;
            numOfQuestions = treasureHuntQuestion.numOfQuestions;
            let questionsLeft = document.getElementById("questions-left");
            questionsLeft.textContent = (currentQuestionIndex + 1) + " of " + numOfQuestions + " Questions";

            //display the player score
            await getScore();
            scoreDisplay.textContent = "Score: " + playerScore;
            document.getElementById("player-score").style.display = "block";

            correctScore = treasureHuntQuestion.correctScore;
            wrongScore = treasureHuntQuestion.wrongScore;
            skipScore = treasureHuntQuestion.skipScore;

            canBeSkipped = treasureHuntQuestion.canBeSkipped;
            requiresLocation = treasureHuntQuestion.requiresLocation;

            if (canBeSkipped === true) {
                document.getElementById("skip").style.display = "block";
            }
            else {
                document.getElementById("skip").style.display = "none";
            }

            if (requiresLocation === true) {
                if (locationDenied === true) {
                    blockLocationQuestion();
                }
                else {
                    getLocation();
                }
            }

        }
        else {
            console.log("Error: ", treasureHuntQuestion.errorMessages);
            document.getElementById("error-message-text").textContent = treasureHuntQuestion.errorMessages;
            document.getElementById("error-alert").style.display = "block";
            
            // when session does not work anymore it will be deleted, so the next reload shows the hunt list 
            setCookie("session", "", -1);
            setCookie("playerName", "", -1);
            setCookie("gameEnd", "", -1);
            setCookie("locationDenied", "", -1);
        }

    }
    catch (error) {
        console.log("Error: ", error);
    }
}

//submit answer for different question types
// ========= BOOLEAN ========= //
document.getElementById("bool-option-true").addEventListener("click", (e) => {
    treasureHuntAnswer = true;
    getAnswer(e.currentTarget);
})
document.getElementById("bool-option-false").addEventListener("click", (e) => {
    treasureHuntAnswer = false;
    getAnswer(e.currentTarget);
})

// ========= MCQ ========= //
document.getElementById("mcq-option-a").addEventListener("click", (e) => {
    treasureHuntAnswer = "A";
    getAnswer(e.currentTarget);
})
document.getElementById("mcq-option-b").addEventListener("click", (e) => {
    treasureHuntAnswer = "B";
    getAnswer(e.currentTarget);
})
document.getElementById("mcq-option-c").addEventListener("click", (e) => {
    treasureHuntAnswer = "C";
    getAnswer(e.currentTarget);
})
document.getElementById("mcq-option-d").addEventListener("click", (e) => {
    treasureHuntAnswer = "D";
    getAnswer(e.currentTarget);
})

// ========= INTEGER, NUMERIC & TEXT ========= //
// for typed answers the input field gets the coloured outline
document.getElementById("submitINTEGER").addEventListener("click", (e) => {
    e.preventDefault();
    treasureHuntAnswer = document.getElementById("answerINTEGER").value;
    getAnswer(document.getElementById("answerINTEGER"));
})
document.getElementById("submitNUMERIC").addEventListener("click", (e) => {
    e.preventDefault();
    treasureHuntAnswer = document.getElementById("answerNUMERIC").value;
    getAnswer(document.getElementById("answerNUMERIC"));
})
document.getElementById("submitTEXT").addEventListener("click", (e) => {
    e.preventDefault();
    treasureHuntAnswer = document.getElementById("answerTEXT").value.toLowerCase();
    getAnswer(document.getElementById("answerTEXT"));
})

//how long the green / red outline stays on the answer
const ANSWER_FEEDBACK_TIME = 1200;
//true while the outline is shown, so the player can't click again
let answerInProgress = false;

//show the result on the chosen answer: green outline = correct, red = wrong
function showAnswerFeedback(answerElement, isCorrect) {
    return new Promise((resolve) => {
        if (!answerElement) {
            resolve();
            return;
        }
        answerElement.classList.add(isCorrect ? "answer-correct" : "answer-wrong");
        answerElement.blur(); //remove focus/hover style so the colour is visible
        setTimeout(() => {
            answerElement.classList.remove("answer-correct", "answer-wrong");
            //clear typed answers
            if (answerElement.tagName === "INPUT") {
                answerElement.value = "";
            }
            resolve();
        }, ANSWER_FEEDBACK_TIME);
    });
}

//answer from API
async function getAnswer(answerElement) {

    if (answerInProgress) {
        return;
    }
    answerInProgress = true;

    console.log("get answer started");

    let url_answer = "https://codecyprus.org/th/api/answer?session=" + session +
        "&answer=" + treasureHuntAnswer;

    try {
        const response = await fetch(url_answer);
        const treasureHuntAnswer = await response.json();

        if (treasureHuntAnswer.status === "OK") {

            //correct = green outline, wrong = red highlight
            await showAnswerFeedback(answerElement, treasureHuntAnswer.correct === true);

            await getQuestion();
        }
        else {
            console.log("Error: ", treasureHuntAnswer.errorMessages);
            document.getElementById("error-message-text").textContent = treasureHuntAnswer.errorMessages;
            document.getElementById("error-alert").style.display = "block";
        }
    }
    catch (error) {
        console.log("Error: ", error);
    }
    finally {
        answerInProgress = false;
    }
}

//skip the question
document.getElementById("skip-button").addEventListener("click", () => {
    skipQuestion();
})

async function skipQuestion() {

    let url_skip = "https://codecyprus.org/th/api/skip?session=" + session;

    try {
        const response = await fetch(url_skip);
        const treasureHuntSkip = await response.json();

        if (treasureHuntSkip.status === "OK") {

            await getScore();

            if (treasureHuntSkip.completed === false) {
               await getQuestion();
            }
            else {
                //go to leaderboards
                gameOver();
            }
        }
        else {
            console.log("Error: ", treasureHuntSkip.errorMessages);
            document.getElementById("error-message-text").textContent = treasureHuntSkip.errorMessages;
            document.getElementById("error-alert").style.display = "block";
        }
    }
    catch (error) {
        console.log("Error: ", error);
    }
}

//restart the game, forget the saved game and start like a new player
document.getElementById("restart-button").addEventListener("click", () => {

    let sure = confirm("Restart the game? Your progress will be lost and you will need a new name.");

    if (sure === true) {
        setCookie("session", "", -1);
        setCookie("playerName", "", -1);
        setCookie("gameEnd", "", -1);
        setCookie("locationDenied", "", -1);

        window.location.href = "app.html"; //reload the page from the start
    }
});


//player score
async function getScore() {

    let url_score = "https://codecyprus.org/th/api/score?session=" + session;

    try {
        const response = await fetch(url_score);
        const treasureHuntScore = await response.json();

        if (treasureHuntScore.status === "OK") {

            playerScore = treasureHuntScore.score;
            scoreDisplay.textContent = "Score: " + playerScore;
        }
        else {
            console.log("Error: ", treasureHuntScore.errorMessages);
        }
    }
    catch (error) {
        console.log("Error: ", error);
    }
}

function getLocation() {

    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(showPosition, locationError);
    }
    else {
        console.log("Geolocation is not supported");
        alert("Geolocation is not supported by your browser.");
    }
}


//if location was denied: hide the answers, only Skip is left
function blockLocationQuestion() {

    document.getElementById(questionType).style.display = "none";

    let message = "This question needs your location. Press Skip to continue (" + skipScore + " points).";

    if (canBeSkipped === false) {
        message = "This question needs your location and can't be skipped. Please allow location access and reload the page.";
    }

    document.getElementById("error-message-text").textContent = message;
    document.getElementById("error-alert").style.display = "block";
}

//the browser could not get the location
function locationError(error) {

    console.log("Location error: ", error.code, error.message);
    
    if (error.code !== 1) {
        return;
    }

    if (locationDenied === false) {

        locationDenied = true;
        setCookie("locationDenied", "true", 2/24);

        if (requiresLocation === true) {
            blockLocationQuestion();
        }
        else {
            document.getElementById("error-message-text").textContent = "Location is off. Questions that need your location will have to be skipped.";
            document.getElementById("error-alert").style.display = "block";
        }
    }
}

async function showPosition(position) {

    latitude = position.coords.latitude;
    longitude = position.coords.longitude;

    let url_location = "https://codecyprus.org/th/api/location?session=" + session +
        "&latitude=" + latitude + "&longitude=" + longitude;

    try {
        const response = await fetch(url_location);
        const treasureHuntLocation = await response.json();

        if (treasureHuntLocation.status === "OK") {
            console.log("location updated");
        }
        else {
            console.log("Error: ", treasureHuntLocation.errorMessages);
        }
    }
    catch (error) {
        console.log("Error: ", error);
    }
}

// location updates every 2 minutes
function locationUpdate() { 
    getLocation();

    //saving the timer into variable so func "gameOver()" can stop it
    locationTimer = setInterval(getLocation, 120000);
}


//end of the game: stop the location timer and show the final score
async function gameOver() {

    //stop sending the location
    clearInterval(locationTimer);
    //stop the countdown
    clearInterval(countdown);

    // after the game ends, saved game is wiped from the cookies
    setCookie("session", "", -1);
    setCookie("playerName", "", -1);
    setCookie("gameEnd", "", -1);
    setCookie("locationDenied", "", -1);

    //get the final score from the server
    await getScore();

    //hide all answer types and the bottom block (time, questions left, skip)
    document.getElementById("BOOLEAN").style.display = "none";
    document.getElementById("MCQ").style.display = "none";
    document.getElementById("INTEGER").style.display = "none";
    document.getElementById("NUMERIC").style.display = "none";
    document.getElementById("TEXT").style.display = "none";
    document.getElementById("bottom-block").style.display = "none";

    //show the final message
    document.getElementById("question").style.display = "block";
    document.getElementById("question-text").textContent = "Hunt complete! Your final score: " + playerScore;
    scoreDisplay.textContent = "Score: " + playerScore;

    // show the leaderboard
    await getLeaderboard();
}

//get the leaderboard, show the top 10 and the players place
async function getLeaderboard() {

    let url_leaderboard = "https://codecyprus.org/th/api/leaderboard?session=" + session +
        "&sorted";

    try {
        const response = await fetch(url_leaderboard);
        const treasureHuntLeaderboard = await response.json();

        if (treasureHuntLeaderboard.status === "OK") {

            let list = document.getElementById("leaderboard-list");
            list.innerHTML = "";

            let myPosition = 0;
            let myScore = 0;

            for (let i = 0; i < treasureHuntLeaderboard.leaderboard.length; i++) {

                let entry = treasureHuntLeaderboard.leaderboard[i];

                if (entry.player === playerName) {
                    myPosition = i + 1;
                    myScore = entry.score;
                }

                if (i < 10) {
                    let listItem = document.createElement("li");
                    listItem.textContent = entry.player + " - " + entry.score;

                    if (entry.player === playerName) {
                        listItem.classList.add("leaderboard-me");
                    }

                    list.appendChild(listItem);
                }
            }

            let positionText = document.getElementById("leaderboard-position");
            if (myPosition > 10) {
                positionText.textContent = "Your place: " + myPosition + ". " + playerName + " - " + myScore;
            }
            else {
                positionText.textContent = "";
            }

            //show the leaderboard section
            document.getElementById("leaderboard").style.display = "block";
        }
        else {
            console.log("Error: ", treasureHuntLeaderboard.errorMessages);
        }
    }
    catch (error) {
        console.log("Error: ", error);
    }
}

//get access to the camera through browser (to use back camera)
Instascan.Camera.prototype.start = async function () {
    this._stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { deviceId: { exact: this.id } }
    });
    return this._stream;
};

//buttons to open, close reader and switch camera
document.getElementById("button-qr").addEventListener("click", qrReader);
document.getElementById("close-qr-reader").addEventListener("click", qrClose);
document.getElementById("switch-camera").addEventListener("click", switchCamera);

var scanner;
let cameras = [];
let currentCamera = 0;

//qr code reader
function qrReader() {

    document.getElementById ('qr-code-reader').style.display = "block";
    document.getElementById ('preview').style.display = "block";
    document.getElementById ('content').style.display = "block";
    document.getElementById ('switch-camera').style.display = "block";

    //default options for scanner
    var opts = {
        continuous: true,
        video: document.getElementById('preview'),
        mirror: false,
        captureImage: false,
        backgroundScan: true,
        refractoryPeriod: 5000,
        scanPeriod: 1
    };

    //create the scanner
    scanner = new Instascan.Scanner(opts);

    //start the camera
    Instascan.Camera.getCameras().then(function(availableCameras) {

        cameras = availableCameras;

        if (cameras.length > 0) {
            currentCamera = 0;
            scanner.start(cameras[currentCamera]);
        } else {
            console.error('No cameras found.');
            alert("No cameras found.");
        }
    }).catch(function (e) {
        console.error(e);
    });

    //content output
    scanner.addListener('scan', function (content) {
        console.log(content);
        document.getElementById("content").innerHTML = content;

        scanner.stop();
        document.getElementById ('preview').style.display = "none";
        document.getElementById ('switch-camera').style.display = "none";

        if (content.startsWith("http://") || content.startsWith("https://")) {
            document.getElementById("content").innerHTML =
                `<a href="${content}" target="_blank">${content}</a>`;
        }
        else {
            document.getElementById("content").onclick = function () {
                navigator.clipboard.writeText(content);
                alert("Copied to clipboard");
            }
        }
    });
}

//close the qr code reader
function qrClose() {
    if (scanner) {
        scanner.stop();
    }
    document.getElementById("qr-code-reader").style.display = "none";
    document.getElementById("content").innerHTML = "";
    document.getElementById("content").onclick = null;
}

//switch between front and back cameras
async function switchCamera() {

    if (cameras.length > 1) {

        let nextCam = currentCamera === 0 ? 1 : 0;

        try {
            await scanner.stop();
            await scanner.start(cameras[nextCam]);
            currentCamera = nextCam;
        }
        catch (error) {
            console.log(error);
            document.getElementById("video-msg").style.display = "block";
            document.getElementById("video-msg").innerHTML = "No other available cameras";

            setTimeout (function () {
                document.getElementById("video-msg").style.display = "none";
            }, 2000)

            qrReader();
        }
    }
}

//help panel
document.getElementById("button-help").addEventListener("click", function () {
    document.getElementById("help").style.display = "block";
});
document.getElementById("close-help").addEventListener("click", function () {
    document.getElementById("help").style.display = "none";
});

//register the service worker
window.onload = () => {
    'use strict';
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('serviceWorker.js');
    }
}

//continue the game after the page reloads (if there is a saved session)
let savedSession = getCookie("session");

if (savedSession !== "") {
    session = savedSession;
    playerName = getCookie("playerName");

    timeLeft = Math.floor((Number(getCookie("gameEnd")) - Date.now()) / 1000);

    document.getElementById("hunt-list").style.display = "none";
    document.getElementById("refresh").style.display = "none";

    startCountdown();
    
    if(getCookie("locationDenied") === "true") {
        locationDenied = true;
    }
    else {
        locationUpdate();
    }

    getQuestion();
}
else {
    getChallenges();
}