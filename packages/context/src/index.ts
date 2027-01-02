/**
 * 注意，本包虽然以ts文件形式存在，但主要用于类型定义，最多包含类型判断之类的简单逻辑
 */

import type { IAsyncDisposable, IDisposable, MaybePromise } from '@idlebox/common';

/** QQ 下行事件的 t 字段，GROUP_AND_C2C_EVENT 是订阅意图而不是事件名 */
export enum QQEventKind {
	/** 机器人加入频道事件 */
	GUILD_CREATE = 'GUILD_CREATE',
	/** 频道资料更新事件 */
	GUILD_UPDATE = 'GUILD_UPDATE',
	/** 机器人退出频道事件 */
	GUILD_DELETE = 'GUILD_DELETE',
	/** 子频道创建事件 */
	CHANNEL_CREATE = 'CHANNEL_CREATE',
	/** 子频道更新事件 */
	CHANNEL_UPDATE = 'CHANNEL_UPDATE',
	/** 子频道删除事件 */
	CHANNEL_DELETE = 'CHANNEL_DELETE',
	/** 频道成员加入事件 */
	GUILD_MEMBER_ADD = 'GUILD_MEMBER_ADD',
	/** 频道成员资料更新事件 */
	GUILD_MEMBER_UPDATE = 'GUILD_MEMBER_UPDATE',
	/** 频道成员退出事件 */
	GUILD_MEMBER_REMOVE = 'GUILD_MEMBER_REMOVE',
	/** 频道消息事件（私域） */
	MESSAGE_CREATE = 'MESSAGE_CREATE',
	/** 频道消息撤回事件（私域） */
	MESSAGE_DELETE = 'MESSAGE_DELETE',
	/** 消息表情表态添加事件 */
	MESSAGE_REACTION_ADD = 'MESSAGE_REACTION_ADD',
	/** 消息表情表态移除事件 */
	MESSAGE_REACTION_REMOVE = 'MESSAGE_REACTION_REMOVE',
	/** 频道私信消息事件 */
	DIRECT_MESSAGE_CREATE = 'DIRECT_MESSAGE_CREATE',
	/** 频道私信撤回事件 */
	DIRECT_MESSAGE_DELETE = 'DIRECT_MESSAGE_DELETE',
	/** 频道 @机器人消息事件 */
	AT_MESSAGE_CREATE = 'AT_MESSAGE_CREATE',
	/** 频道消息撤回事件（公域） */
	PUBLIC_MESSAGE_DELETE = 'PUBLIC_MESSAGE_DELETE',
	/** 单聊消息事件 */
	C2C_MESSAGE_CREATE = 'C2C_MESSAGE_CREATE',
	/** 群聊 @机器人消息事件 */
	GROUP_AT_MESSAGE_CREATE = 'GROUP_AT_MESSAGE_CREATE',
	/** 群聊消息事件（全量模式） */
	GROUP_MESSAGE_CREATE = 'GROUP_MESSAGE_CREATE',
	/** 用户添加机器人事件 */
	FRIEND_ADD = 'FRIEND_ADD',
	/** 用户删除机器人事件 */
	FRIEND_DEL = 'FRIEND_DEL',
	/** 单聊主动消息接收关闭事件 */
	C2C_MSG_REJECT = 'C2C_MSG_REJECT',
	/** 单聊主动消息接收开启事件 */
	C2C_MSG_RECEIVE = 'C2C_MSG_RECEIVE',
	/** 机器人加入群聊事件 */
	GROUP_ADD_ROBOT = 'GROUP_ADD_ROBOT',
	/** 机器人退出群聊事件 */
	GROUP_DEL_ROBOT = 'GROUP_DEL_ROBOT',
	/** 群聊消息接收关闭事件（已下线） */
	GROUP_MSG_REJECT = 'GROUP_MSG_REJECT',
	/** 群聊消息接收开启事件（已下线） */
	GROUP_MSG_RECEIVE = 'GROUP_MSG_RECEIVE',
	/** 机器人主动消息开关变更事件 */
	GROUP_BOT_PROACTIVE_MSG_CHANGE = 'GROUP_BOT_PROACTIVE_MSG_CHANGE',
	/** 机器人接收消息范围变更事件 */
	GROUP_BOT_RECV_SCOPE_CHANGE = 'GROUP_BOT_RECV_SCOPE_CHANGE',
	/** 机器人管理员权限变更事件 */
	GROUP_BOT_PERMISSION_CHANGE = 'GROUP_BOT_PERMISSION_CHANGE',
	/** 群成员加入事件 */
	GROUP_MEMBER_ADD = 'GROUP_MEMBER_ADD',
	/** 群成员退出事件 */
	GROUP_MEMBER_REMOVE = 'GROUP_MEMBER_REMOVE',
	/** 群成员角色变更事件 */
	GROUP_MEMBER_ROLE_CHANGE = 'GROUP_MEMBER_ROLE_CHANGE',
	/** 加群申请事件 */
	GROUP_JOIN_REQUEST = 'GROUP_JOIN_REQUEST',
	/** 互动事件 */
	INTERACTION_CREATE = 'INTERACTION_CREATE',
	/** 消息审核通过事件 */
	MESSAGE_AUDIT_PASS = 'MESSAGE_AUDIT_PASS',
	/** 消息审核不通过事件 */
	MESSAGE_AUDIT_REJECT = 'MESSAGE_AUDIT_REJECT',
	/** 论坛主题创建事件 */
	FORUM_THREAD_CREATE = 'FORUM_THREAD_CREATE',
	/** 论坛主题更新事件 */
	FORUM_THREAD_UPDATE = 'FORUM_THREAD_UPDATE',
	/** 论坛主题删除事件 */
	FORUM_THREAD_DELETE = 'FORUM_THREAD_DELETE',
	/** 论坛帖子创建事件 */
	FORUM_POST_CREATE = 'FORUM_POST_CREATE',
	/** 论坛帖子删除事件 */
	FORUM_POST_DELETE = 'FORUM_POST_DELETE',
	/** 论坛回复创建事件 */
	FORUM_REPLY_CREATE = 'FORUM_REPLY_CREATE',
	/** 论坛回复删除事件 */
	FORUM_REPLY_DELETE = 'FORUM_REPLY_DELETE',
	/** 论坛发表审核结果事件 */
	FORUM_PUBLISH_AUDIT_RESULT = 'FORUM_PUBLISH_AUDIT_RESULT',
	/** 音频开始播放事件 */
	AUDIO_START = 'AUDIO_START',
	/** 音频播放结束事件 */
	AUDIO_FINISH = 'AUDIO_FINISH',
	/** 上麦事件 */
	AUDIO_ON_MIC = 'AUDIO_ON_MIC',
	/** 下麦事件 */
	AUDIO_OFF_MIC = 'AUDIO_OFF_MIC',
}

declare const unknownEventKind: unique symbol;
export type QQUnknownEventKind = string & { readonly [unknownEventKind]: true };
const qqEventKinds = new Map<string, QQEventKind>(Object.values(QQEventKind).map((kind) => [kind, kind]));

/** 保留未被当前类型定义收录的事件名 */
export function parseQQEventKind(kind: string): QQEventKind | QQUnknownEventKind {
	return qqEventKinds.get(kind) ?? (kind as QQUnknownEventKind);
}

export enum QQMessageKind {
	/** 普通文本消息 */
	TEXT = 0,
	/** 结构化卡片消息 */
	ARK = 3,
	/** 并行消息 */
	PARALLEL = 101,
	/** 聊天记录消息 */
	CHAT_HISTORY = 102,
	/** 引用消息 */
	REFERENCE = 103,
	/** 戳一戳消息 */
	NUDGE = 104,
}

export enum QQMemberRole {
	/** 群成员 */
	MEMBER = 'member',
	/** 群管理员 */
	ADMIN = 'admin',
	/** 群主 */
	OWNER = 'owner',
}
export type QQMentionScope = 'all' | 'single';
export type QQReceiveMessageSetting = 'all' | 'only_mention' | 'mention_and_context';
export type QQBotPermission = 'remove_member' | 'recall_others_message' | 'at_all_members';
export type QQFriendAddScene = 1000 | 1001 | 1002 | 1003 | 1004 | 2001 | 2002 | 2003 | 2004;
export type QQInteractionKind = 11 | 12 | 13 | 14 | 15 | 16 | 18 | 19;
export type QQInteractionScene = 'c2c' | 'group' | 'guild';
export type QQChatKind = 0 | 1 | 2;
export type QQChannelKind = 0 | 2 | 4 | 10005 | 10006 | 10007;
export type QQChannelSubKind = 0 | 1 | 2 | 3;

/**
 * 消息发送者
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/c2c_message_create.html
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/group_at_message_create.html
 */
export interface IQQEventAuthor {
	readonly id: string;
	readonly username: string;
	readonly avatar: string;
	readonly bot: boolean;
	readonly union_openid?: string;
}

/**
 * 单聊消息发送者
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/c2c_message_create.html
 */
export interface IQQC2CEventAuthor extends IQQEventAuthor {
	readonly user_openid: string;
}

/**
 * 群聊消息发送者
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/group_at_message_create.html
 */
export interface IQQGroupEventAuthor extends IQQEventAuthor {
	readonly member_openid: string;
	readonly member_role: QQMemberRole;
	readonly member_nickname: string;
}

/**
 * 消息附件
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/c2c_message_create.html
 */
export interface IQQAttachment {
	readonly url: string;
}

/**
 * 单聊或群聊消息附件
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/c2c_message_create.html
 */
export interface IQQChatAttachment extends IQQAttachment {
	readonly content_type: string;
	readonly filename: string;
	readonly height?: number;
	readonly width?: number;
	readonly size: number;
	readonly voice_wav_url?: string;
	readonly asr_refer_text?: string;
}

/**
 * QQ 事件载荷的基础类型；未知字段不假定具体类型
 * @see https://bot.qq.com/wiki/develop/api-v2/dev-prepare/event-emit/payload.html
 */
export interface IQQEventData {
	readonly [key: string]: unknown;
}

/**
 * 消息场景
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/c2c_message_create.html
 */
export interface IQQMessageScene {
	readonly source: 'default';
	readonly ext: readonly string[];
}

/**
 * 消息提及的用户
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/group_at_message_create.html
 */
export interface IQQMention {
	readonly id: string;
	readonly username: string;
	readonly bot: boolean;
	readonly member_openid: string;
	readonly member_role: QQMemberRole;
	readonly member_nickname: string;
	readonly is_you: boolean;
	readonly scope: QQMentionScope;
}

/**
 * 结构化卡片消息数据
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/c2c_message_create.html
 */
export interface IQQArkData {
	readonly prompt: string;
	readonly ark_type: 'tuwen' | 'feed' | 'miniapp' | 'map' | 'contact_card' | 'video_share' | 'music_together' | 'picture';
	readonly ark_name: string;
	readonly fields: Readonly<Record<string, unknown>>;
}

/**
 * 并行消息、聊天记录或引用消息的子消息
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/c2c_message_create.html
 */
export interface IQQMessageElement {
	readonly msg_idx: string;
	readonly message_type: QQMessageKind;
	readonly content: string;
	readonly attachments: readonly IQQChatAttachment[];
	readonly ark_data?: IQQArkData;
	readonly msg_elements?: readonly IQQMessageElement[];
}

/**
 * 戳一戳用户
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/c2c_message_create.html
 */
export interface IQQNudgeUser {
	readonly id: string;
	readonly username: string;
	readonly union_openid?: string;
}

/**
 * 单聊戳一戳用户
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/c2c_message_create.html
 */
export interface IQQC2CNudgeUser extends IQQNudgeUser {
	readonly user_openid: string;
}

/**
 * 群聊戳一戳用户
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/group_at_message_create.html
 */
export interface IQQGroupNudgeUser extends IQQNudgeUser {
	readonly member_openid: string;
	readonly member_nickname: string;
	readonly bot: boolean;
	readonly is_you: boolean;
}

/**
 * 戳一戳消息数据
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/c2c_message_create.html
 */
export interface IQQNudge<T extends IQQNudgeUser = IQQNudgeUser> {
	readonly from: T;
	readonly to: T;
	readonly action: string;
}

/**
 * 单聊、群聊和频道消息的公共字段
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/c2c_message_create.html
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/group_at_message_create.html
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/group_message_create.html
 */
export interface IQQMessageEventData extends IQQEventData {
	readonly id: string;
	readonly author: IQQEventAuthor;
	readonly content: string;
	readonly timestamp: string;
	readonly attachments: readonly IQQAttachment[];
}

/**
 * 单聊和群聊消息的公共字段
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/c2c_message_create.html
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/group_at_message_create.html
 */
export interface IQQChatMessageEventData extends IQQMessageEventData {
	readonly message_type: QQMessageKind;
	readonly message_scene: IQQMessageScene;
	readonly attachments: readonly IQQChatAttachment[];
	readonly ark_data?: IQQArkData;
	readonly msg_elements?: readonly IQQMessageElement[];
	readonly nudge?: IQQNudge;
}

/**
 * 单聊消息事件
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/c2c_message_create.html
 */
export interface IQQC2CMessageEventData extends IQQChatMessageEventData {
	readonly author: IQQC2CEventAuthor;
	readonly nudge?: IQQNudge<IQQC2CNudgeUser>;
}

/**
 * 群聊 @机器人或群聊全量消息事件
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/group_at_message_create.html
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/group_message_create.html
 */
export interface IQQGroupMessageEventData extends IQQChatMessageEventData {
	readonly author: IQQGroupEventAuthor;
	readonly group_openid: string;
	readonly mentions: readonly IQQMention[];
	readonly union_group_openid?: string;
	readonly nudge?: IQQNudge<IQQGroupNudgeUser>;
}

/**
 * 好友事件及单聊主动消息接收开关事件的公共字段
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/friend_del.html
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/c2c_msg_receive.html
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/c2c_msg_reject.html
 */
export interface IQQFriendEventData extends IQQEventData {
	readonly timestamp: number;
	readonly openid: string;
}

/**
 * 用户添加好友事件
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/friend_add.html
 */
export interface IQQFriendAddEventData extends IQQFriendEventData {
	readonly scene: QQFriendAddScene;
	readonly scene_param: string;
	readonly author: { readonly union_openid: string };
	readonly short_code: string;
}

/**
 * 用户删除好友事件
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/friend_del.html
 */
export interface IQQFriendDeleteEventData extends IQQFriendEventData {
	readonly author: { readonly union_openid: string };
}

/**
 * 机器人加入或退出群聊事件，以及群管理事件的公共字段
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/group_add_robot.html
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/group_del_robot.html
 */
export interface IQQGroupEventData extends IQQEventData {
	readonly timestamp: number;
	readonly group_openid: string;
	readonly op_member_openid: string;
	readonly union_group_openid?: string;
}

/**
 * 群成员加入或退出事件的公共字段
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/group_member_add.html
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/group_member_remove.html
 */
export interface IQQGroupMemberEventData extends IQQEventData {
	readonly timestamp: number;
	readonly group_openid: string;
	readonly member_openid: string;
	readonly union_group_openid?: string;
}

/**
 * 群成员退出事件
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/group_member_remove.html
 */
export interface IQQGroupMemberRemoveEventData extends IQQGroupMemberEventData {
	readonly user_openid: string;
}

/**
 * 群成员角色变更事件
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/group_member_role_change.html
 */
export interface IQQGroupMemberRoleChangeEventData extends IQQGroupEventData {
	readonly member_openid: string;
	readonly member_role: QQMemberRole;
	readonly previous_member_role: QQMemberRole;
	readonly admin_permissions?: readonly { readonly permission: QQBotPermission; readonly group_authorized: boolean }[];
}

/**
 * 机器人主动消息开关变更事件
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/group_bot_proactive_msg_change.html
 */
export interface IQQGroupBotProactiveMessageEventData extends IQQGroupEventData {
	readonly bot_openid: string;
	readonly allow_proactive_msg: boolean;
	readonly previous_allow_proactive_msg: boolean;
}

/**
 * 机器人接收消息范围变更事件
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/group_bot_recv_scope_change.html
 */
export interface IQQGroupBotReceiveScopeEventData extends IQQGroupEventData {
	readonly bot_openid: string;
	readonly recv_msg_setting: QQReceiveMessageSetting;
	readonly previous_recv_msg_setting: QQReceiveMessageSetting;
}

/**
 * 机器人管理员权限变更事件
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/group_bot_permission_change.html
 */
export interface IQQGroupBotPermissionEventData extends IQQGroupEventData {
	readonly bot_openid: string;
	readonly changes: readonly { readonly permission: QQBotPermission; readonly enabled: boolean }[];
}

/**
 * 加群申请事件
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/group_join_request.html
 */
export interface IQQGroupJoinRequestEventData extends IQQEventData {
	readonly group_openid: string;
	readonly join_request_id: string;
	readonly member_openid: string;
	readonly username: string;
	readonly union_openid?: string;
	readonly risk_tips?: string;
	readonly apply_at: string;
	readonly apply_source: 'self_apply' | 'invited';
	readonly invited_by?: string;
	readonly bot: boolean;
	readonly verify_info: {
		readonly method: 'verify_message' | 'admin_review_qa';
		readonly verify_message?: string;
		readonly review_qa_list?: readonly { readonly question: string; readonly answer: string }[];
	};
	readonly auto_approved?: { readonly strategy_id: string };
}

/**
 * 互动事件
 * @see https://bot.qq.com/wiki/develop/api-v2/autogen/event/interaction_create.html
 */
export interface IQQInteractionEventData extends IQQEventData {
	readonly id: string;
	readonly type: QQInteractionKind;
	readonly scene: QQInteractionScene;
	readonly chat_type: QQChatKind;
	readonly timestamp: string;
	readonly guild_id?: string;
	readonly channel_id?: string;
	readonly user_openid?: string;
	readonly group_openid?: string;
	readonly group_member_openid?: string;
	readonly application_id: string;
	readonly version: number;
	readonly data: {
		readonly type: QQInteractionKind;
		readonly resolved: {
			readonly button_data?: string;
			readonly button_id?: string;
			readonly user_id?: string;
			readonly feature_id?: string;
			readonly message_id?: string;
			readonly feedback_opt?: 'LIKE' | 'UNLIKE';
			readonly checked?: number;
			readonly action?: string;
			readonly message_scene?: { readonly ext: readonly string[] };
			readonly authorize_data?: {
				readonly opt_scene: 'setting' | 'dialog';
				readonly scope: 'c2c_push' | 'group_push';
			};
		};
	};
}

/**
 * 频道创建、资料更新或退出事件
 * @see https://bot.qq.com/wiki/develop/api-v2/server-inter/channel/manage/guild/model.html
 */
export interface IQQGuildEventData extends IQQEventData {
	readonly id: string;
	readonly name: string;
	readonly icon: string;
	readonly owner_id: string;
	readonly member_count: number;
	readonly max_members: number;
	readonly description: string;
	readonly joined_at: string;
	readonly op_user_id: string;
}

/**
 * 子频道创建、更新或删除事件
 * @see https://bot.qq.com/wiki/develop/api-v2/server-inter/channel/manage/channel/model.html
 */
export interface IQQChannelEventData extends IQQEventData {
	readonly id: string;
	readonly guild_id: string;
	readonly name: string;
	readonly type: QQChannelKind;
	readonly sub_type: QQChannelSubKind;
	readonly position: number;
	readonly owner_id: string;
	readonly op_user_id: string;
}

/**
 * 频道成员加入、资料更新或退出事件
 * @see https://bot.qq.com/wiki/develop/api-v2/server-inter/channel/role/guild_member.html
 */
export interface IQQGuildMemberEventData extends IQQEventData {
	readonly guild_id: string;
	readonly joined_at: string;
	readonly nick: string;
	readonly op_user_id: string;
	readonly user: IQQEventAuthor;
	readonly roles: readonly string[];
}

/**
 * 频道消息、频道 @机器人消息或频道私信事件
 * @see https://bot.qq.com/wiki/develop/api-v2/server-inter/channel/message/event.html
 * @see https://bot.qq.com/wiki/develop/api-v2/server-inter/message/template/model.html
 */
export interface IQQChannelMessageEventData extends IQQMessageEventData {
	readonly channel_id: string;
	readonly guild_id: string;
	readonly edited_timestamp: string;
	readonly mention_everyone: boolean;
	readonly mentions: readonly IQQEventAuthor[];
	readonly member: { readonly nick: string; readonly joined_at: string; readonly roles: readonly string[]; readonly user?: IQQEventAuthor };
	readonly seq: number;
	readonly seq_in_channel: string;
	readonly message_reference: { readonly message_id: string; readonly ignore_get_message_error: boolean };
}

/**
 * 频道消息撤回事件
 * @see https://bot.qq.com/wiki/develop/api-v2/server-inter/message/template/model.html
 */
export interface IQQMessageDeleteEventData extends IQQEventData {
	readonly message: IQQChannelMessageEventData;
	readonly op_user: IQQEventAuthor;
}

/**
 * 消息审核通过或不通过事件
 * @see https://bot.qq.com/wiki/develop/api-v2/server-inter/channel/message/event.html
 */
export interface IQQMessageAuditEventData extends IQQEventData {
	readonly audit_id: string;
	readonly message_id?: string;
	readonly guild_id: string;
	readonly channel_id: string;
	readonly audit_time: string;
	readonly create_time: string;
	readonly seq_in_channel: string;
}

/**
 * 消息表情表态添加或移除事件
 * @see https://bot.qq.com/wiki/develop/api-v2/openapi/reaction/model.html
 */
export interface IQQMessageReactionEventData extends IQQEventData {
	readonly user_id: string;
	readonly guild_id: string;
	readonly channel_id: string;
	readonly emoji: { readonly id: string; readonly type: number };
	readonly target: { readonly id: string; readonly type: number };
}

/**
 * 音频播放或上下麦事件
 * @see https://bot.qq.com/wiki/develop/api-v2/server-inter/channel/content/audio/model.html
 */
export interface IQQAudioEventData extends IQQEventData {
	readonly guild_id: string;
	readonly channel_id: string;
	readonly audio_url?: string;
	readonly text?: string;
}

/**
 * 论坛消息的富文本元素
 * @see https://bot.qq.com/wiki/develop/api-v2/server-inter/channel/content/forum/model.html
 */
export interface IQQForumRichObject {
	readonly type: 1 | 2 | 3 | 4 | 5 | 10 | 11;
	readonly text_info?: { readonly text: string };
	readonly at_info?: {
		readonly type: 1 | 2 | 3;
		readonly user_info?: { readonly id: string; readonly nick: string };
		readonly role_info?: { readonly role_id: string | number; readonly name: string; readonly color: number };
		readonly guild_info?: { readonly guild_id: string | number; readonly guild_name: string };
	};
	readonly url_info?: { readonly url: string; readonly display_text: string };
	readonly emoji_info?: { readonly id: string | number; readonly type: string; readonly name: string; readonly url: string };
	readonly channel_info?: { readonly channel_id: string | number; readonly channel_name: string };
}

/**
 * 论坛主题创建、更新或删除事件
 * @see https://bot.qq.com/wiki/develop/api-v2/server-inter/channel/content/forum/forum.html
 */
export interface IQQForumThreadEventData extends IQQEventData {
	readonly guild_id: string | number;
	readonly channel_id: string | number;
	readonly author_id: string | number;
	readonly thread_info: {
		readonly thread_id: string;
		readonly title: string | readonly IQQForumRichObject[];
		readonly content: string | readonly IQQForumRichObject[];
		readonly date_time: string;
	};
}

/**
 * 论坛帖子创建或删除事件
 * @see https://bot.qq.com/wiki/develop/api-v2/server-inter/channel/content/forum/forum.html
 */
export interface IQQForumPostEventData extends IQQEventData {
	readonly guild_id: string | number;
	readonly channel_id: string | number;
	readonly author_id: string | number;
	readonly post_info: {
		readonly thread_id: string;
		readonly post_id: string;
		readonly content: string | readonly IQQForumRichObject[];
		readonly date_time: string;
	};
}

/**
 * 论坛回复创建或删除事件
 * @see https://bot.qq.com/wiki/develop/api-v2/server-inter/channel/content/forum/forum.html
 */
export interface IQQForumReplyEventData extends IQQEventData {
	readonly guild_id: string | number;
	readonly channel_id: string | number;
	readonly author_id: string | number;
	readonly reply_info: {
		readonly thread_id: string;
		readonly post_id: string;
		readonly reply_id: string;
		readonly content: string | readonly IQQForumRichObject[];
		readonly date_time: string;
	};
}

/**
 * 论坛发表审核结果事件
 * @see https://bot.qq.com/wiki/develop/api-v2/server-inter/channel/content/forum/forum.html
 */
export interface IQQForumAuditEventData extends IQQEventData {
	readonly guild_id: string | number;
	readonly channel_id: string | number;
	readonly author_id: string | number;
	readonly thread_id: string;
	readonly post_id: string;
	readonly reply_id: string;
	readonly type: 1 | 2 | 3;
	readonly result: 0 | 1;
	readonly err_msg?: string;
}

/**
 * 已核实事件名与其 d 字段的对应关系
 * @see https://bot.qq.com/wiki/develop/api-v2/dev-prepare/event-emit/payload.html
 */
export interface IQQEventPayloadMap {
	readonly [QQEventKind.GUILD_CREATE]: IQQGuildEventData;
	readonly [QQEventKind.GUILD_UPDATE]: IQQGuildEventData;
	readonly [QQEventKind.GUILD_DELETE]: IQQGuildEventData;
	readonly [QQEventKind.CHANNEL_CREATE]: IQQChannelEventData;
	readonly [QQEventKind.CHANNEL_UPDATE]: IQQChannelEventData;
	readonly [QQEventKind.CHANNEL_DELETE]: IQQChannelEventData;
	readonly [QQEventKind.GUILD_MEMBER_ADD]: IQQGuildMemberEventData;
	readonly [QQEventKind.GUILD_MEMBER_UPDATE]: IQQGuildMemberEventData;
	readonly [QQEventKind.GUILD_MEMBER_REMOVE]: IQQGuildMemberEventData;
	readonly [QQEventKind.MESSAGE_CREATE]: IQQChannelMessageEventData;
	readonly [QQEventKind.AT_MESSAGE_CREATE]: IQQChannelMessageEventData;
	readonly [QQEventKind.DIRECT_MESSAGE_CREATE]: IQQChannelMessageEventData;
	readonly [QQEventKind.MESSAGE_DELETE]: IQQMessageDeleteEventData;
	readonly [QQEventKind.PUBLIC_MESSAGE_DELETE]: IQQMessageDeleteEventData;
	readonly [QQEventKind.MESSAGE_REACTION_ADD]: IQQMessageReactionEventData;
	readonly [QQEventKind.MESSAGE_REACTION_REMOVE]: IQQMessageReactionEventData;
	readonly [QQEventKind.MESSAGE_AUDIT_PASS]: IQQMessageAuditEventData;
	readonly [QQEventKind.MESSAGE_AUDIT_REJECT]: IQQMessageAuditEventData;
	readonly [QQEventKind.AUDIO_START]: IQQAudioEventData;
	readonly [QQEventKind.AUDIO_FINISH]: IQQAudioEventData;
	readonly [QQEventKind.AUDIO_ON_MIC]: IQQAudioEventData;
	readonly [QQEventKind.AUDIO_OFF_MIC]: IQQAudioEventData;
	readonly [QQEventKind.C2C_MESSAGE_CREATE]: IQQC2CMessageEventData;
	readonly [QQEventKind.GROUP_AT_MESSAGE_CREATE]: IQQGroupMessageEventData;
	readonly [QQEventKind.GROUP_MESSAGE_CREATE]: IQQGroupMessageEventData;
	readonly [QQEventKind.FRIEND_ADD]: IQQFriendAddEventData;
	readonly [QQEventKind.FRIEND_DEL]: IQQFriendDeleteEventData;
	readonly [QQEventKind.C2C_MSG_REJECT]: IQQFriendEventData;
	readonly [QQEventKind.C2C_MSG_RECEIVE]: IQQFriendEventData;
	readonly [QQEventKind.GROUP_ADD_ROBOT]: IQQGroupEventData;
	readonly [QQEventKind.GROUP_DEL_ROBOT]: IQQGroupEventData;
	readonly [QQEventKind.GROUP_MSG_REJECT]: IQQGroupEventData;
	readonly [QQEventKind.GROUP_MSG_RECEIVE]: IQQGroupEventData;
	readonly [QQEventKind.GROUP_BOT_PROACTIVE_MSG_CHANGE]: IQQGroupBotProactiveMessageEventData;
	readonly [QQEventKind.GROUP_BOT_RECV_SCOPE_CHANGE]: IQQGroupBotReceiveScopeEventData;
	readonly [QQEventKind.GROUP_BOT_PERMISSION_CHANGE]: IQQGroupBotPermissionEventData;
	readonly [QQEventKind.GROUP_MEMBER_ADD]: IQQGroupMemberEventData;
	readonly [QQEventKind.GROUP_MEMBER_REMOVE]: IQQGroupMemberRemoveEventData;
	readonly [QQEventKind.GROUP_MEMBER_ROLE_CHANGE]: IQQGroupMemberRoleChangeEventData;
	readonly [QQEventKind.GROUP_JOIN_REQUEST]: IQQGroupJoinRequestEventData;
	readonly [QQEventKind.INTERACTION_CREATE]: IQQInteractionEventData;
	readonly [QQEventKind.FORUM_THREAD_CREATE]: IQQForumThreadEventData;
	readonly [QQEventKind.FORUM_THREAD_UPDATE]: IQQForumThreadEventData;
	readonly [QQEventKind.FORUM_THREAD_DELETE]: IQQForumThreadEventData;
	readonly [QQEventKind.FORUM_POST_CREATE]: IQQForumPostEventData;
	readonly [QQEventKind.FORUM_POST_DELETE]: IQQForumPostEventData;
	readonly [QQEventKind.FORUM_REPLY_CREATE]: IQQForumReplyEventData;
	readonly [QQEventKind.FORUM_REPLY_DELETE]: IQQForumReplyEventData;
	readonly [QQEventKind.FORUM_PUBLISH_AUDIT_RESULT]: IQQForumAuditEventData;
}

/** 未知事件名仍按原样传递，已知事件可用 isQQEvent 收窄载荷类型 */
export interface IEvent<K extends string = QQEventKind | QQUnknownEventKind> {
	id: number; // d1的自增ID字段
	receivedAt: number; // 写入 D1 的时间(毫秒)
	eventKind: K; // QQ 事件的 t 字段
	payload: K extends keyof IQQEventPayloadMap ? IQQEventPayloadMap[K] : IQQEventData; // QQ 事件 d 字段
}

/** 仅检查事件名，不校验载荷字段 */
export function isQQEvent<K extends QQEventKind & keyof IQQEventPayloadMap>(event: IEvent, kind: K): event is IEvent<K> {
	return event.eventKind === kind;
}

export interface IEventHandler {
	/**
	 * 收到事件，首先无条件调用filter，如果返回true，引擎会锁定该记录，成功后调用process，失败不报错也不会处理
	 */
	filter(event: IEvent): MaybePromise<boolean>;

	/**
	 * 处理事件
	 */
	process(event: IEvent): MaybePromise<void>;
}

export interface IMedia<T> {
	readonly id: string;
	readonly content: T; // 媒体内容，可能是Buffer或文件路径
	// metadata?
}

export type QQTargetKind = 'group' | 'user';

export interface IMessageTarget {
	readonly kind: QQTargetKind;
	readonly openid: string;
}

export interface IMediaReference {
	readonly mediaId?: string;
	readonly uri?: string;
	readonly url?: string;
	readonly fileInfo?: string;
}

export interface IMessageOptions {
	readonly msgId?: string;
	readonly msgSeq?: number;
}

export interface IMessageMarkdownOptions {
	readonly forceVerify?: boolean;
}

export interface IUploadMediaOptions {
	readonly filename?: string;
	readonly contentType?: string;
}

export interface IUploadedMedia {
	readonly id: string;
	readonly filename: string;
	readonly contentType: string;
	readonly size: number;
	readonly createdAt: number;
	readonly expiresAt: number;
	/** 暴露给外部的 HTTPS 下载地址 */
	readonly url: string;
	/** qqbot-media:// 引用 */
	readonly uri: string;
}

export interface ISendResult {
	readonly [key: string]: unknown;
}

export interface IPluginContext {
	register(disposable: IAsyncDisposable): void;

	/**
	 * 主入口: 添加事件处理器
	 *
	 * 销毁返回的对象停止处理事件
	 */
	addEventHandler(handler: IEventHandler): IDisposable;

	/**
	 * 读取媒体文件到内存
	 */
	readMedia(id: string): Promise<IMedia<Buffer>>;

	/**
	 * 下载媒体文件
	 */
	downloadMedia(id: string, path?: string): Promise<IMedia<string>>;

	/**
	 * 上传媒体到 Worker 代传存储，返回 URL 与 qqbot-media:// 引用
	 */
	uploadMedia(data: Blob, options?: IUploadMediaOptions): Promise<IUploadedMedia>;

	/**
	 * 发送文本消息
	 */
	sendText(target: IMessageTarget, content: string, options?: IMessageOptions): Promise<ISendResult>;

	/**
	 * 发送多媒体消息，media 可以是代传媒体引用、QQ file_info 或 URL
	 */
	sendMedia(target: IMessageTarget, media: IMediaReference, options?: IMessageOptions): Promise<ISendResult>;

	/**
	 * 发送 Markdown 消息
	 */
	sendMarkdown(target: IMessageTarget, content: string, options?: IMessageOptions & IMessageMarkdownOptions): Promise<ISendResult>;
}
