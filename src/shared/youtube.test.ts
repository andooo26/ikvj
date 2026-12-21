import { describe, expect, it } from 'vitest';
import { pageKind, searchUrl, videoId } from './youtube';

describe('searchUrl', () => {
  it.each([
    ['  lofi hip hop  ', 'lofi%20hip%20hop'],
    ['ボカロ', '%E3%83%9C%E3%82%AB%E3%83%AD'],
    ['再現.leaper', '%E5%86%8D%E7%8F%BE.leaper'],
    ['Mr.Children', 'Mr.Children'],
    ['example.com/video', 'example.com%2Fvideo'],
    ['https://youtu.be/aqz-KE-bpKQ', 'https%3A%2F%2Fyoutu.be%2Faqz-KE-bpKQ'],
  ])('searches YouTube for %s', (input, query) => {
    expect(searchUrl(input)).toBe(`https://www.youtube.com/results?search_query=${query}`);
  });

  it('ignores empty input', () => {
    expect(searchUrl('   ')).toBeNull();
  });
});

describe('pageKind', () => {
  it.each([
    ['https://www.youtube.com/watch?v=aqz-KE-bpKQ', 'watch'],
    ['https://www.youtube.com/shorts/aqz-KE-bpKQ', 'watch'],
    ['https://m.youtube.com/watch?v=aqz-KE-bpKQ', 'watch'],
    ['https://www.youtube.com/', 'browse'],
    ['https://www.youtube.com/results?search_query=x', 'browse'],
    ['https://www.youtube.com/@channel', 'browse'],
    ['https://accounts.google.com/v3/signin/identifier?continue=https%3A%2F%2Fwww.youtube.com%2Fwatch', 'browse'],
    ['https://accounts.google.co.jp/accounts/SetSID', 'browse'],
    ['https://myaccount.google.com/', 'browse'],
    ['https://drive.google.com/file/d/x/view', 'other'],
    ['https://accounts.google.com.example.com/', 'other'],
    ['https://vimeo.com/123', 'other'],
    ['https://notyoutube.com/watch?v=aqz-KE-bpKQ', 'other'],
    ['not a url', 'other'],
  ])('%s is %s', (url, kind) => {
    expect(pageKind(url)).toBe(kind);
  });
});

describe('videoId', () => {
  it('extracts the id or returns null', () => {
    expect(videoId('https://www.youtube.com/watch?list=x&v=aqz-KE-bpKQ')).toBe('aqz-KE-bpKQ');
    expect(videoId('https://www.youtube.com/')).toBeNull();
  });
});
