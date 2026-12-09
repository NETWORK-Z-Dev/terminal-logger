import fs from "fs";

const bracketPairs = {
    "(": {close: ")", key: "()"},
    "{": {close: "}", key: "{}"},
    "[": {close: "]", key: "[]"},
    ">": {close: "<", key: "><"},
    "\u00bb": {close: "\u00ab", key: "\u00bb\u00ab"},
};
const closingBrackets = new Set(
    Object.values(bracketPairs).map(entry => entry.close),
);
const defaultHighlightColor = "\x1b[1m\x1b[33m";
const trueColorValues = new Map([
    ["\x1b[30m", "0;0;0"],
    ["\x1b[31m", "255;0;0"],
    ["\x1b[32m", "0;255;0"],
    ["\x1b[33m", "255;255;0"],
    ["\x1b[34m", "0;0;255"],
    ["\x1b[35m", "255;0;255"],
    ["\x1b[36m", "0;255;255"],
    ["\x1b[37m", "255;255;255"],
]);

function findHighlightRanges(message) {
    const stack = [];
    const ranges = [];

    for (let index = 0; index < message.length; index += 1) {
        const char = message[index];
        const bracket = bracketPairs[char];
        if (bracket) {
            stack.push({start: index, ...bracket});
            continue;
        }
        if (!closingBrackets.has(char)) continue;

        for (let stackIndex = stack.length - 1; stackIndex >= 0; stackIndex -= 1) {
            const current = stack[stackIndex];
            if (current.close !== char) continue;
            ranges.push({
                start: current.start,
                end: index + 1,
                key: current.key,
            });
            stack.splice(stackIndex, 1);
            break;
        }
    }

    return ranges
        .sort((a, b) => a.start - b.start || b.end - a.end)
        .reduce((merged, range) => {
            const previous = merged.at(-1);
            if (previous && range.start <= previous.end) {
                previous.end = Math.max(previous.end, range.end);
            } else {
                merged.push({...range});
            }
            return merged;
        }, []);
}

export function highlightLogGroups(message, baseColor, options = {}) {
    if (typeof message !== "string" || options.highlight === false) return message;

    const ranges = findHighlightRanges(message);
    if (ranges.length === 0) return message;

    let result = "";
    let cursor = 0;
    for (const range of ranges) {
        const highlightColor = options.bracketColors?.[range.key]
            ?? options.highlightColor
            ?? defaultHighlightColor;
        result += message.slice(cursor, range.start);
        result += Logger.colors.reset
            + highlightColor
            + message.slice(range.start, range.end)
            + Logger.colors.reset
            + baseColor;
        cursor = range.end;
    }
    return result + message.slice(cursor);
}

export default class Logger {
    static logDebug = false;

    static colors = {
        reset: "\x1b[0m",
        bright: "\x1b[1m",
        dim: "\x1b[2m",
        underscore: "\x1b[4m",
        blink: "\x1b[5m",
        reverse: "\x1b[7m",
        hidden: "\x1b[8m",

        fgBlack: "\x1b[30m",
        fgRed: "\x1b[31m",
        fgGreen: "\x1b[32m",
        fgYellow: "\x1b[33m",
        fgBlue: "\x1b[34m",
        fgMagenta: "\x1b[35m",
        fgCyan: "\x1b[36m",
        fgWhite: "\x1b[37m",
        fgGray: "\x1b[90m",

        bgBlack: "\x1b[40m",
        bgRed: "\x1b[41m",
        bgGreen: "\x1b[42m",
        bgYellow: "\x1b[43m",
        bgBlue: "\x1b[44m",
        bgMagenta: "\x1b[45m",
        bgCyan: "\x1b[46m",
        bgWhite: "\x1b[47m"
    };

    static log(level, message, color = Logger.colors.fgWhite, options = {}) {
        if (message instanceof Error) {
            Logger.printErrorWithFrame(level, message, color);
            return;
        }

        console.log(
            `${color}${Logger.displayDate()}[${level}]`,
            highlightLogGroups(message, color, options),
            Logger.colors.reset
        );
    }

    static sensitive(value, color = Logger.colors.fgCyan) {
        const background = {
            [Logger.colors.fgBlack]: Logger.colors.bgBlack,
            [Logger.colors.fgRed]: Logger.colors.bgRed,
            [Logger.colors.fgGreen]: Logger.colors.bgGreen,
            [Logger.colors.fgYellow]: Logger.colors.bgYellow,
            [Logger.colors.fgBlue]: Logger.colors.bgBlue,
            [Logger.colors.fgMagenta]: Logger.colors.bgMagenta,
            [Logger.colors.fgCyan]: Logger.colors.bgCyan,
            [Logger.colors.fgWhite]: Logger.colors.bgWhite,
        }[color] ?? Logger.colors.bgBlack;

        const rgb = trueColorValues.get(color);
        const sensitiveColor = rgb
            ? `\x1b[38;2;${rgb}m\x1b[48;2;${rgb}m`
            : color + background;
        return `${sensitiveColor}${String(value)}${Logger.colors.reset}${color}`;
    }

    static printErrorWithFrame(level, err, color) {
        const reset = Logger.colors.reset;

        console.log(
            `${color}${Logger.displayDate()}[${level}] ${err.name}: ${err.message}${reset}`
        );

        if (!err.stack) return;

        const stackLines = err.stack.split("\n");
        const firstFrame = stackLines.find(l => l.includes("(") && l.includes(":"));
        const match = firstFrame?.match(/\((.*):(\d+):(\d+)\)/);

        if (!match) {
            console.log(`${color}${err.stack}${reset}`);
            return;
        }

        const [, file, lineStr, colStr] = match;
        const line = parseInt(lineStr, 10);
        const col = parseInt(colStr, 10);

        try {
            const lines = fs.readFileSync(file, "utf8").split("\n");
            const start = Math.max(0, line - 3);
            const end = Math.min(lines.length, line + 2);

            for (let i = start; i < end; i++) {
                const ln = String(i + 1).padStart(3, " ");
                console.log(`${color}${ln} | ${lines[i]}${reset}`);
                if (i + 1 === line) {
                    console.log(
                        `${color}    | ${" ".repeat(Math.max(col - 1, 0))}^${reset}`
                    );
                }
            }
        } catch {
        }

        for (const l of stackLines.slice(1)) {
            console.log(`${color}${l}${reset}`);
        }
    }

    static space(amount = 1) {
        for (let i = 0; i < amount; i++) console.log(" ");
    }

    static info(message, color = "", options = {}) {
        Logger.log(
            "INFO",
            message,
            color ? Logger.colors.fgCyan + color : Logger.colors.fgCyan,
            options,
        );
    }

    static success(message, color = "", options = {}) {
        Logger.log(
            "SUCCESS",
            message,
            color ? Logger.colors.fgGreen + color : Logger.colors.fgGreen,
            options,
        );
    }

    static warn(message, color = "", options = {}) {
        Logger.log(
            "WARN",
            message,
            color ? Logger.colors.fgYellow + color : Logger.colors.fgYellow,
            options,
        );
    }

    static error(message, color = "", options = {}) {
        Logger.log(
            "ERROR",
            message,
            color ? Logger.colors.fgRed + color : Logger.colors.fgRed,
            options,
        );
    }

    static debug(message, color = "", options = {}) {
        if (!Logger.logDebug) return;
        Logger.log(
            "DEBUG",
            message,
            color
                ? Logger.colors.bright + Logger.colors.fgBlack + color
                : Logger.colors.bright + Logger.colors.fgBlack,
            options,
        );
    }

    static displayDate() {
        const d = new Date();
        const date =
            d.getFullYear() +
            "-" +
            String(d.getMonth() + 1).padStart(2, "0") +
            "-" +
            String(d.getDate()).padStart(2, "0");
        const time =
            String(d.getHours()).padStart(2, "0") +
            ":" +
            String(d.getMinutes()).padStart(2, "0") +
            ":" +
            String(d.getSeconds()).padStart(2, "0");
        return `[${date} ${time}] `;
    }
}
