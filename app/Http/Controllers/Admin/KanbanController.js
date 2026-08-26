// app/Http/Controllers/Admin/KanbanController.js
'use strict';

import KanbanService from '#services/Kanban/KanbanService.js';
import KanbanRealtimeTicketService from '#services/Kanban/KanbanRealtimeTicketService.js';
import {
  requestApp, safeResolve, responseStatus, param, query, number, safePlain, idOf,
} from '#services/Kanban/KanbanSupport.js';

function body(req) {
  if (req?.body && typeof req.body === 'object') return req.body;
  try {
    const all = req?.all?.();
    if (all && typeof all === 'object') return all;
  } catch {}
  return Object.create(null);
}

function requestId(req) {
  return String(
    req?.id
    || req?.requestId
    || req?.headers?.['x-request-id']
    || req?.header?.('x-request-id')
    || '',
  );
}

function publicModel(model) {
  return { ...safePlain(model), id: idOf(model), _id: idOf(model) };
}

function errorPayload(req, error, fallback = 'Kanban request failed.') {
  return {
    ok: false,
    code: typeof error?.code === 'string' ? error.code : 'KANBAN_ERROR',
    message: error?.message || fallback,
    details: error?.details || null,
    request_id: requestId(req) || null,
  };
}

function safeFilename(value) {
  return String(value || 'attachment').replace(/[\r\n"\\/]+/g, '-').slice(0, 180) || 'attachment';
}

export default class KanbanController {
  service(req) {
    const app = requestApp(req);
    return safeResolve(app, 'kanban.service') || KanbanService.fromRequest(req);
  }

  ticketService(req) {
    const app = requestApp(req);
    return safeResolve(app, 'kanban.realtime.tickets') || new KanbanRealtimeTicketService();
  }

  actor(req) {
    return this.service(req).currentUser(req);
  }

  index(req, res) {
    return res.render('app-kanban');
  }

  async bootstrap(req, res) {
    try {
      const service = this.service(req);
      return res.json({ ok: true, ...(await service.bootstrap(service.currentUser(req), req)) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not load Kanban.'));
    }
  }

  async users(req, res) {
    try {
      const service = this.service(req);
      const actor = service.currentUser(req);
      return res.json({ ok: true, users: await service.usersForAssignment(actor) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not load users.'));
    }
  }

  async realtimeTicket(req, res) {
    try {
      const actor = this.actor(req);
      const ticket = this.ticketService(req).sign(actor);
      return res.json({
        ok: true,
        ticket,
        namespace: '/kanban',
        expires_in: Number(process.env.KANBAN_REALTIME_TICKET_TTL || 180),
      });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not create realtime ticket.'));
    }
  }

  async showBoard(req, res) {
    try {
      const service = this.service(req);
      const filters = {
        q: query(req, 'q', ''),
        column_id: query(req, 'column_id', ''),
        status: query(req, 'status', ''),
        priority: query(req, 'priority', ''),
        assigned_to: query(req, 'assigned_to', ''),
        due: query(req, 'due', ''),
        cursor: query(req, 'cursor', ''),
        limit: query(req, 'limit', service.taskPageSize),
      };
      return res.json({ ok: true, ...(await service.boardDetail(service.currentUser(req), param(req, 'id'), req, filters)) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not load board.'));
    }
  }

  async storeBoard(req, res) {
    try {
      const service = this.service(req);
      const actor = service.currentUser(req);
      const board = await service.createBoard(actor, body(req), req);
      return res.status(201).json({ ok: true, message: 'Board created.', board: await service.boardDto(board, actor, { includeMembers: true, includeColumns: true }) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not create board.'));
    }
  }

  async updateBoard(req, res) {
    try {
      const service = this.service(req);
      const actor = service.currentUser(req);
      const board = await service.updateBoard(actor, param(req, 'id'), body(req), req);
      return res.json({ ok: true, message: 'Board updated.', board: await service.boardDto(board, actor, { includeMembers: true, includeColumns: true }) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not update board.'));
    }
  }

  async destroyBoard(req, res) {
    try {
      const service = this.service(req);
      const board = await service.archiveBoard(service.currentUser(req), param(req, 'id'), req);
      return res.json({ ok: true, message: 'Board archived.', board: publicModel(board) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not archive board.'));
    }
  }

  async members(req, res) {
    try {
      const service = this.service(req);
      const detail = await service.boardDetail(service.currentUser(req), param(req, 'id'), req, { limit: 20 });
      return res.json({ ok: true, board: detail.board, members: detail.members });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not load board members.'));
    }
  }

  async inviteMember(req, res) {
    try {
      const service = this.service(req);
      const actor = service.currentUser(req);
      const member = await service.inviteBoardMember(actor, param(req, 'id'), body(req), req);
      return res.status(201).json({ ok: true, message: 'Board invitation sent.', member: service.memberDto(member) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not invite board member.'));
    }
  }

  async updateMember(req, res) {
    try {
      const service = this.service(req);
      const member = await service.updateBoardMember(service.currentUser(req), param(req, 'id'), param(req, 'userId'), body(req), req);
      return res.json({ ok: true, message: 'Board member updated.', member: service.memberDto(member) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not update board member.'));
    }
  }

  async removeMember(req, res) {
    try {
      const service = this.service(req);
      const member = await service.removeBoardMember(service.currentUser(req), param(req, 'id'), param(req, 'userId'), req);
      return res.json({ ok: true, message: 'Board member removed.', member: service.memberDto(member) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not remove board member.'));
    }
  }

  async respondBoardInvitation(req, res) {
    try {
      const service = this.service(req);
      const response = body(req).response || body(req).status || 'declined';
      const member = await service.respondBoardInvitation(service.currentUser(req), param(req, 'id'), response, req);
      return res.json({ ok: true, message: `Board invitation ${member.get?.('status') || response}.`, membership: service.memberDto(member) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not respond to board invitation.'));
    }
  }

  async storeColumn(req, res) {
    try {
      const service = this.service(req);
      const column = await service.createColumn(service.currentUser(req), param(req, 'id'), body(req), req);
      return res.status(201).json({ ok: true, message: 'Column created.', column: service.columnDto(column) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not create column.'));
    }
  }

  async updateColumn(req, res) {
    try {
      const service = this.service(req);
      const column = await service.updateColumn(service.currentUser(req), param(req, 'columnId'), body(req), req);
      return res.json({ ok: true, message: 'Column updated.', column: service.columnDto(column) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not update column.'));
    }
  }

  async destroyColumn(req, res) {
    try {
      const service = this.service(req);
      const column = await service.archiveColumn(service.currentUser(req), param(req, 'columnId'), req);
      return res.json({ ok: true, message: 'Column archived.', column: service.columnDto(column) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not archive column.'));
    }
  }

  async storeLabel(req, res) {
    try {
      const service = this.service(req);
      const label = await service.createLabel(service.currentUser(req), param(req, 'id'), body(req), req);
      return res.status(201).json({ ok: true, message: 'Label created.', label: publicModel(label) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not create label.'));
    }
  }

  async updateLabel(req, res) {
    try {
      const service = this.service(req);
      const label = await service.updateLabel(service.currentUser(req), param(req, 'labelId'), body(req), req);
      return res.json({ ok: true, message: 'Label updated.', label: publicModel(label) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not update label.'));
    }
  }

  async destroyLabel(req, res) {
    try {
      const service = this.service(req);
      const label = await service.archiveLabel(service.currentUser(req), param(req, 'labelId'), req);
      return res.json({ ok: true, message: 'Label archived.', label: publicModel(label) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not archive label.'));
    }
  }

  async storeTask(req, res) {
    try {
      const service = this.service(req);
      const actor = service.currentUser(req);
      const task = await service.createTask(actor, body(req), req);
      return res.status(201).json({ ok: true, message: 'Task created.', task: await service.taskDto(task, actor, { detailed: true }) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not create task.'));
    }
  }

  async showTask(req, res) {
    try {
      const service = this.service(req);
      return res.json({ ok: true, task: await service.taskDetail(service.currentUser(req), param(req, 'id')) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not load task.'));
    }
  }

  async updateTask(req, res) {
    try {
      const service = this.service(req);
      const actor = service.currentUser(req);
      const task = await service.updateTask(actor, param(req, 'id'), body(req), req);
      return res.json({ ok: true, message: 'Task updated.', task: await service.taskDto(task, actor, { detailed: true }) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not update task.'));
    }
  }

  async destroyTask(req, res) {
    try {
      const service = this.service(req);
      const task = await service.archiveTask(service.currentUser(req), param(req, 'id'), req);
      return res.json({ ok: true, message: 'Task archived.', task: publicModel(task) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not archive task.'));
    }
  }

  async respondTaskInvitation(req, res) {
    try {
      const service = this.service(req);
      const response = body(req).response || body(req).status || 'declined';
      const assignment = await service.respondTaskInvitation(service.currentUser(req), param(req, 'id'), response, req);
      return res.json({ ok: true, message: `Task invitation ${assignment.get?.('status') || response}.`, assignment: service.assignmentDto(assignment) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not respond to task invitation.'));
    }
  }

  async addComment(req, res) {
    try {
      const service = this.service(req);
      const comment = await service.addComment(service.currentUser(req), param(req, 'id'), body(req), req);
      return res.status(201).json({ ok: true, message: 'Comment added.', comment: publicModel(comment) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not add comment.'));
    }
  }

  async addChecklistItem(req, res) {
    try {
      const service = this.service(req);
      const item = await service.addChecklistItem(service.currentUser(req), param(req, 'id'), body(req), req);
      return res.status(201).json({ ok: true, message: 'Checklist item added.', item: publicModel(item) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not add checklist item.'));
    }
  }

  async toggleChecklistItem(req, res) {
    try {
      const service = this.service(req);
      const item = await service.toggleChecklistItem(service.currentUser(req), param(req, 'id'), param(req, 'itemId'), req);
      return res.json({ ok: true, message: 'Checklist item updated.', item: publicModel(item) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not update checklist item.'));
    }
  }

  async uploadAttachments(req, res) {
    try {
      const service = this.service(req);
      const attachments = await service.uploadAttachments(service.currentUser(req), param(req, 'id'), req);
      return res.status(201).json({
        ok: true,
        message: `${attachments.length} attachment(s) uploaded.`,
        attachments: attachments.map((attachment) => ({
          ...publicModel(attachment),
          download_url: `/admin/kanban/attachments/${encodeURIComponent(idOf(attachment))}/download`,
        })),
      });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not upload attachments.'));
    }
  }

  async downloadAttachment(req, res) {
    try {
      const service = this.service(req);
      const { attachment, disk } = await service.attachmentForDownload(service.currentUser(req), param(req, 'id'));
      const data = await disk.read(attachment.get?.('path') || attachment.path);
      const filename = safeFilename(attachment.get?.('original_name') || attachment.original_name);
      res.header?.('content-type', attachment.get?.('mime_type') || attachment.mime_type || 'application/octet-stream');
      res.header?.('content-disposition', `inline; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`);
      res.header?.('cache-control', 'private, no-store, max-age=0');
      return res.send(data);
    } catch (error) {
      const status = responseStatus(error);
      return res.status(status).send(error?.message || 'Could not download attachment.');
    }
  }

  async deleteAttachment(req, res) {
    try {
      const service = this.service(req);
      const attachment = await service.deleteAttachment(service.currentUser(req), param(req, 'id'), req);
      return res.json({ ok: true, message: 'Attachment deleted.', attachment: publicModel(attachment) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not delete attachment.'));
    }
  }

  async reorder(req, res) {
    try {
      const service = this.service(req);
      const board = await service.reorder(service.currentUser(req), body(req), req);
      return res.json({ ok: true, message: 'Board order saved.', board: await service.boardDto(board, service.currentUser(req)) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not save board order.'));
    }
  }

  async notifications(req, res) {
    try {
      const service = this.service(req);
      return res.json({ ok: true, notifications: await service.notificationsFor(service.currentUser(req), { limit: number(query(req, 'limit', 50), 50) }) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not load notifications.'));
    }
  }

  async markNotificationRead(req, res) {
    try {
      const service = this.service(req);
      const notification = await service.markNotificationRead(service.currentUser(req), param(req, 'id'));
      return res.json({ ok: true, notification: publicModel(notification) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Could not update notification.'));
    }
  }

  async publicBoardPage(req, res) {
    try {
      const service = this.service(req);
      const data = await service.publicBoard(param(req, 'slug'), { q: query(req, 'q', '') });
      return res.render('public-kanban-board', { kanban: data, board: data.board });
    } catch (error) {
      return res.status(responseStatus(error)).render('errors/404', { message: error?.message || 'Public board not found.' });
    }
  }

  async publicBoardJson(req, res) {
    try {
      const service = this.service(req);
      return res.json({ ok: true, ...(await service.publicBoard(param(req, 'slug'), { q: query(req, 'q', '') })) });
    } catch (error) {
      return res.status(responseStatus(error)).json(errorPayload(req, error, 'Public board not found.'));
    }
  }
}

export { KanbanController };