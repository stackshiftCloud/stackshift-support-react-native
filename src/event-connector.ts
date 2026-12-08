export type SupportEventRequest = {
  url: string;
  headers: Record<string, string>;
};

export type SupportEventHandlers = {
  open(status: number): void;
  chunk(text: string): void;
  close(): void;
};

export type SupportEventConnection = { close(): void };

export type SupportEventConnector = (
  request: SupportEventRequest,
  handlers: SupportEventHandlers,
) => SupportEventConnection;

export const xhrEventConnector: SupportEventConnector = (request, handlers) => {
  const xhr = new XMLHttpRequest();
  let offset = 0,
    opened = false,
    finished = false;
  const open = () => {
    if (opened || finished || xhr.readyState < 2) return;
    opened = true;
    handlers.open(xhr.status);
  };
  const read = () => {
    open();
    if (finished) return;
    const text = xhr.responseText;
    if (text.length <= offset) return;
    const chunk = text.slice(offset);
    offset = text.length;
    handlers.chunk(chunk);
  };
  const finish = () => {
    if (finished) return;
    if (xhr.readyState === 4) read();
    if (finished) return;
    finished = true;
    handlers.close();
  };
  xhr.open("GET", request.url);
  xhr.withCredentials = false;
  for (const [name, value] of Object.entries(request.headers))
    xhr.setRequestHeader(name, value);
  xhr.onreadystatechange = open;
  xhr.onprogress = read;
  xhr.onload = finish;
  xhr.onerror = finish;
  xhr.ontimeout = finish;
  xhr.send();
  return {
    close() {
      if (finished) return;
      finished = true;
      xhr.abort();
    },
  };
};
