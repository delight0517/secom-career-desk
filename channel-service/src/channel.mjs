// Comment replies and video edits. Nothing is written without the user's confirm; nothing fetched is stored.
const bad = (message) => Object.assign(new Error(message), { status: 400, shown: true });

async function myChannel(yt) {
  const channel = (await yt('channels', { part: 'id,contentDetails', mine: 'true' })).items?.[0];
  if (!channel) throw Object.assign(new Error('이 계정에는 유튜브 채널이 없어요.'), { status: 404, shown: true });
  return channel;
}

export const listComments = {
  prepare: () => async (yt) => {
    const channel = await myChannel(yt);
    const data = await yt('commentThreads', { part: 'snippet', allThreadsRelatedToChannelId: channel.id, maxResults: '50', order: 'time', textFormat: 'plainText' });
    const comments = (data.items || [])
      .filter((t) => !t.snippet.totalReplyCount && t.snippet.topLevelComment.snippet.authorChannelId?.value !== channel.id)
      .map((t) => ({ id: t.id, author: t.snippet.topLevelComment.snippet.authorDisplayName, text: t.snippet.topLevelComment.snippet.textOriginal }));
    const isQuestion = (c) => /[?？]/.test(c.text);
    return { comments: comments.sort((a, b) => isQuestion(b) - isQuestion(a)) };
  },
};

export const postReply = {
  prepare: (input) => {
    const parentId = String(input?.parentId || '');
    const text = String(input?.text || '').trim();
    if (!/^[\w.-]{1,100}$/.test(parentId) || !text || text.length > 1000) throw bad('답글은 1~1000자예요.');
    if (input.confirmed !== true) throw bad('공개 답글이라 확인이 필요해요.');
    return async (yt) => {
      await yt('comments', { part: 'snippet' }, { method: 'POST', body: JSON.stringify({ snippet: { parentId, textOriginal: text } }) });
      return { ok: true };
    };
  },
};

export const listVideos = {
  prepare: () => async (yt) => {
    const channel = await myChannel(yt);
    const list = await yt('playlistItems', { part: 'contentDetails', playlistId: channel.contentDetails.relatedPlaylists.uploads, maxResults: '20' });
    const ids = (list.items || []).map((i) => i.contentDetails.videoId);
    if (!ids.length) return { videos: [] };
    const data = await yt('videos', { part: 'snippet,status,statistics', id: ids.join(',') });
    return { videos: (data.items || []).map((v) => ({ id: v.id, title: v.snippet.title, description: v.snippet.description, privacy: v.status.privacyStatus, views: v.statistics?.viewCount || '0' })) };
  },
};

export const editVideo = {
  prepare: (input) => {
    const id = String(input?.id || '');
    const title = String(input?.title || '').trim();
    const description = String(input?.description || '');
    if (!/^[\w-]{1,20}$/.test(id) || !title || title.length > 100 || /[<>]/.test(title + description) || new TextEncoder().encode(description).length > 5000) throw bad('제목이나 설명을 확인해 주세요.');
    if (input.confirmed !== true) throw bad('영상 정보를 바꾸려면 확인이 필요해요.');
    return async (yt) => {
      const channel = await myChannel(yt);
      const video = (await yt('videos', { part: 'snippet', id })).items?.[0];
      if (!video || (video.snippet.channelId && video.snippet.channelId !== channel.id)) throw bad('내 영상이 아니에요.');
      // An update replaces the whole snippet, so carry over what the user did not change.
      const { categoryId, tags, defaultLanguage } = video.snippet;
      await yt('videos', { part: 'snippet' }, { method: 'PUT', body: JSON.stringify({ id, snippet: { title, description, categoryId, tags, defaultLanguage } }) });
      return { ok: true };
    };
  },
};
