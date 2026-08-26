'use strict';
export const WS_STUDIO_FEATURE_PRESETS=Object.freeze({
 chat:Object.freeze({namespace:'/chat',command:'MessageSend',broadcast:'MessageCreated',room:'Chat',presence:'User'}),
 notifications:Object.freeze({namespace:'/notifications',command:'NotificationAcknowledge',broadcast:'NotificationCreated',room:'UserNotifications',presence:'User'}),
 presence:Object.freeze({namespace:'/presence',command:'PresenceUpdate',broadcast:'PresenceChanged',room:'Presence',presence:'User'}),
 collaboration:Object.freeze({namespace:'/collaboration',command:'OperationSubmit',broadcast:'OperationApplied',room:'Document',presence:'DocumentUser'}),
 dashboard:Object.freeze({namespace:'/dashboard',command:'DashboardSubscribe',broadcast:'DashboardUpdated',room:'Dashboard',presence:'Viewer'}),
 webrtc:Object.freeze({namespace:'/rtc',command:'RtcSignal',broadcast:'RtcPeerSignal',room:'Meeting',presence:'Peer',rtc:true}),
 durable:Object.freeze({namespace:'/durable',command:'DurableSubmit',broadcast:'DurableDelivered',room:'Durable',presence:'Consumer',durability:true,recovery:true}),
});
export function resolveWebSocketStudioPreset(name='chat'){return WS_STUDIO_FEATURE_PRESETS[String(name).toLowerCase()]||WS_STUDIO_FEATURE_PRESETS.chat;}
