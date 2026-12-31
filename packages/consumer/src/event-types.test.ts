import {
	isQQEvent,
	parseQQEventKind,
	QQEventKind,
	QQMemberRole,
	QQMessageKind,
	type IEvent,
	type IQQC2CMessageEventData,
	type IQQEventData,
	type IQQGroupJoinRequestEventData,
} from 'context';
import { describe, expect, expectTypeOf, it } from 'vitest';

describe('QQ 事件类型', () => {
	it('按事件名收窄消息和好友载荷', () => {
		const events: IEvent[] = [
			{
				id: 1,
				receivedAt: 1,
				eventKind: QQEventKind.C2C_MESSAGE_CREATE,
				payload: {
					id: 'message',
					content: 'hello',
					timestamp: '2026-07-21T10:00:00+08:00',
					message_type: QQMessageKind.REFERENCE,
					message_scene: { source: 'default', ext: [] },
					attachments: [],
					msg_elements: [{ msg_idx: '1', message_type: QQMessageKind.TEXT, content: '引用', attachments: [] }],
					author: { id: 'user', username: 'name', avatar: '', bot: false, user_openid: 'user' },
				},
			},
			{
				id: 2,
				receivedAt: 2,
				eventKind: QQEventKind.FRIEND_ADD,
				payload: { timestamp: 1784570523, openid: 'user', scene: 1001, scene_param: '', short_code: '', author: { union_openid: 'user' } },
			},
		];

		for (const event of events) {
			if (isQQEvent(event, QQEventKind.C2C_MESSAGE_CREATE)) {
				expectTypeOf(event.payload).toEqualTypeOf<IQQC2CMessageEventData>();
				expect(event.payload.msg_elements?.[0].content).toBe('引用');
			}
			if (isQQEvent(event, QQEventKind.FRIEND_ADD)) {
				expectTypeOf(event.payload.timestamp).toEqualTypeOf<number>();
				expect(event.payload.openid).toBe('user');
			}
		}
	});

	it('未知事件保持原样，已知事件可指定载荷类型', () => {
		// @ts-expect-error 外部未知事件名必须经过解析
		const invalid: IEvent['eventKind'] = 'FUTURE_EVENT';
		expect(invalid).toBe('FUTURE_EVENT');
		const unknown: IEvent = { id: 1, receivedAt: 1, eventKind: parseQQEventKind('FUTURE_EVENT'), payload: { extra: 'value' } };
		expect(isQQEvent(unknown, QQEventKind.GROUP_JOIN_REQUEST)).toBe(false);
		expect(unknown.eventKind).toBe('FUTURE_EVENT');
		expect(unknown.payload.extra).toBe('value');

		const join: IEvent<typeof QQEventKind.GROUP_JOIN_REQUEST> = {
			id: 2,
			receivedAt: 2,
			eventKind: QQEventKind.GROUP_JOIN_REQUEST,
			payload: {
				group_openid: 'group',
				join_request_id: 'request',
				member_openid: 'member',
				username: 'name',
				apply_at: '2026-08-05T16:21:40+08:00',
				apply_source: 'self_apply',
				bot: false,
				verify_info: { method: 'verify_message' },
			},
		};
		expectTypeOf(join.payload).toEqualTypeOf<IQQGroupJoinRequestEventData>();
		expect(join.payload.apply_source).toBe('self_apply');
		expect(parseQQEventKind('C2C_MESSAGE_CREATE')).toBe(QQEventKind.C2C_MESSAGE_CREATE);
	});

	it('各事件载荷只要求各自定义的字段', () => {
		expectTypeOf<IQQEventData['id']>().toEqualTypeOf<unknown>();
		// @ts-expect-error 单聊消息必须包含消息 ID、发送者及其余必需字段
		const incomplete: IEvent<QQEventKind.C2C_MESSAGE_CREATE>['payload'] = { content: 'hello' };
		expect(incomplete.content).toBe('hello');

		const group: IEvent<QQEventKind.GROUP_AT_MESSAGE_CREATE>['payload'] = {
			id: 'message',
			content: 'hello',
			timestamp: '2026-07-21T10:00:00+08:00',
			message_type: QQMessageKind.TEXT,
			message_scene: { source: 'default', ext: [] },
			attachments: [],
			author: { id: 'user', username: 'name', avatar: '', bot: false, member_openid: 'member', member_role: QQMemberRole.MEMBER, member_nickname: 'name' },
			group_openid: 'group',
			mentions: [],
		};
		expectTypeOf(group.group_openid).toEqualTypeOf<string>();
		expectTypeOf(group.author.member_openid).toEqualTypeOf<string>();
		expect(group.group_openid).toBe('group');
	});

	it('论坛事件按枚举值收窄载荷', () => {
		const event: IEvent = {
			id: 1,
			receivedAt: 1,
			eventKind: QQEventKind.FORUM_THREAD_CREATE,
			payload: {
				guild_id: 'guild',
				channel_id: 'channel',
				author_id: 'author',
				thread_info: {
					thread_id: 'thread',
					title: [{ type: 1, text_info: { text: '标题' } }],
					content: '内容',
					date_time: '2026-07-21T10:00:00+08:00',
				},
			},
		};
		if (!isQQEvent(event, QQEventKind.FORUM_THREAD_CREATE)) throw new Error('事件类型不匹配');
		expect(event.payload.thread_info.thread_id).toBe('thread');
	});
});
