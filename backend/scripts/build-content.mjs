import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { levels, placementQuestions, version } from '../content/track.mjs';

const root = fileURLToPath(new URL('../../vendor/ai-engineering-from-scratch', import.meta.url));
const output = fileURLToPath(new URL('../src/generated/curriculum.json', import.meta.url));
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));
const catalog = await readJson(resolve(root, 'catalog.json'));
const license = await readFile(resolve(root, 'LICENSE'), 'utf8');
const lessons = {};
const sourceRoot = 'https://github.com/rohitg00/ai-engineering-from-scratch/blob/main';
const usedKeys = new Set();

function sections(markdown) {
  const chunks = [];
  let title = 'Overview';
  let body = [];
  let fence = '';
  function add() {
    const text = body.join('\n').trim();
    if (!text) return;
    for (let start = 0; start < text.length; start += 1250) {
      chunks.push({ title, text: text.slice(start, start + 1400) });
    }
  }
  for (const line of markdown.split('\n')) {
    const marker = line.match(/^\s{0,3}(`{3,}|~{3,})/)?.[1];
    if (marker && (!fence || (marker[0] === fence[0] && marker.length >= fence.length))) {
      fence = fence ? '' : marker;
    }
    const heading = !fence && line.match(/^#{1,4}\s+(.+)/)?.[1];
    if (heading) {
      add();
      title = heading;
      body = [];
    } else {
      body.push(line);
    }
  }
  add();
  return chunks;
}

const published = [];
for (const level of levels) {
  published.push({ id: level.id, title: level.title, description: level.description, lessonIds: [] });
  for (const [id, key, title, minutes, project] of level.lessons) {
    if (lessons[id] || (key && usedKeys.has(key))) throw new Error(`Duplicate lesson: ${id}`);
    const levelEntry = published.at(-1);
    levelEntry.lessonIds.push(id);
    if (project) {
      lessons[id] = { id, title, minutes, kind: 'project', level: level.id, markdown: project, quiz: [], chunks: sections(project), source: null };
      continue;
    }
    usedKeys.add(key);
    const [phase, lesson] = key.split('/').map(Number);
    const entry = catalog.phases.find(item => item.num === phase)?.lessons.find(item => item.num === lesson);
    if (!entry?.has_docs) throw new Error(`Missing source lesson: ${key}`);
    const relative = `${entry.path}/docs/en.md`;
    const markdown = await readFile(resolve(root, relative), 'utf8');
    let quiz = [];
    if (entry.has_quiz) {
      const quizFile = await readJson(resolve(root, entry.path, 'quiz.json'));
      const questions = Array.isArray(quizFile) ? quizFile : quizFile.questions;
      const selected = questions.filter(question => question.stage === 'post');
      quiz = (selected.length ? selected : questions).map((question, index) => {
        const text = question.question ?? question.q;
        const options = question.options ?? question.choices;
        const correct = question.correct ?? question.answer;
        if (typeof text !== 'string' || !Array.isArray(options) || options.some(option => typeof option !== 'string')
            || !Number.isInteger(correct) || correct < 0 || correct >= options.length) {
          throw new Error(`Invalid answer format: ${id}, question ${index + 1}`);
        }
        return { id: `q${index + 1}`, text, options, correct, explanation: question.explanation ?? '' };
      });
    }
    lessons[id] = {
      id, title, minutes, kind: 'lesson', level: level.id, markdown, quiz, chunks: sections(markdown),
      source: `${sourceRoot}/${relative}`,
    };
  }
}

await mkdir(dirname(output), { recursive: true });
await writeFile(output, JSON.stringify({ version, levels: published, lessons, placementQuestions, license }));
console.log(`Prepared ${Object.keys(lessons).length} modules across ${published.length} levels.`);
