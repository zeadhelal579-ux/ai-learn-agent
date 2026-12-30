// Restricts each browser project to the isolated localhost audit.
import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
const projects=['chromium','firefox','webkit'].map(browserName=>({name:browserName,use:{browserName}}));
export default defineConfig({
  testDir:'.',testMatch:'ui.spec.mjs',timeout:30_000,expect:{timeout:6_000},workers:1,
  projects,outputDir:'../docs/audit/browser-results',reporter:[['list'],['json',{outputFile:fileURLToPath(new URL('../docs/audit/logs/browser-results.json', import.meta.url))}]],
});
