import { Icon } from '../Icon';
import { act, api, count, type Comment, type Me, type Topic } from './api';
import { Standing } from './Hare';
import { Reply } from './Pull';
import { courseLink } from './route';
import { Act, Conversation, Empty, Name, useLoad, useText, Waiting } from './ui';

export function TopicView({ repo, number, me }: { repo: string; number: string; me: Me }) {
  const path = 'repos/' + repo + '/topics/' + number;
  const { data, error, set } = useLoad(() => api<{ topic: Topic; conversation: Comment[] }>(path), [path]);
  const [text, setText] = useText(path);
  if (error && !data) return <Empty>{error}</Empty>;
  if (!data) return <Waiting />;
  const { topic, conversation } = data;
  return <div class="talk">
    <header class="subject">
      <h1>{topic.title} <span>#{topic.number}</span></h1>
      <p class="byline"><span class={'state ' + (topic.open ? 'open' : 'merged')}><Icon name="comment" />{topic.open ? 'open' : 'closed'}</span>
        <span><Name login={topic.author.login} /> started this · {count(conversation.length, 'comment')}</span></p>
      <Standing people={[topic.author.login, ...conversation.map(item => item.author.login)]} />
    </header>
    <Conversation items={[{ id: 0, author: topic.author, body: topic.body, at: topic.createdAt }, ...conversation]} />
    {topic.open && <Reply me={me} label="Add a comment" text={text} set={setText}>
      <Act class="button primary" disabled={!text.trim()} run={() => act(me, async () => {
        const { comment } = await api<{ comment: Comment }>(path + '/comments', 'POST', { body: text.trim() });
        set({ topic, conversation: [...conversation, comment] }); setText('');
      })}>Comment</Act>
    </Reply>}
  </div>;
}

export function NewTopic({ repo, id, me }: { repo: string; id: string; me: Me }) {
  const [title, setTitle] = useText(repo + '/title'), [body, setBody] = useText(repo + '/body');
  return <div class="talk form">
    <h1>New discussion</h1>
    <label for="topic-title">Title</label>
    <input id="topic-title" type="text" maxLength={120} value={title} onInput={e => setTitle(e.currentTarget.value)} />
    <label for="topic-body">Description</label>
    <textarea id="topic-body" rows={6} maxLength={5000} value={body} onInput={e => setBody(e.currentTarget.value)} />
    <div class="actions"><Act class="button primary" disabled={!title.trim()} run={() => act(me, async () => {
      const { topic } = await api<{ topic: Topic }>('repos/' + repo + '/topics', 'POST', { title: title.trim(), body: body.trim() });
      setTitle(''); setBody('');
      location.hash = courseLink(repo, id, 'topics', topic.number);
    })}>{me.person ? 'Start discussion' : 'Sign in with GitHub to post'}</Act></div>
  </div>;
}
