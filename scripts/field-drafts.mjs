/**
 * Rascunhos dos campos de texto (puro, sem DOM e sem Foundry).
 *
 * Digitar grava com um atraso curto. Com um temporizador único para a janela inteira, escrever
 * em um segundo campo antes do fim do atraso cancelava a gravação do primeiro. Aqui cada alvo
 * (grafo + tipo + id) guarda o seu próprio rascunho, com todos os campos alterados, e as
 * gravações saem em fila: a próxima só lê o grafo depois que a anterior terminou.
 */

const keyOf = ({ graphId, kind, id }) => JSON.stringify([graphId, kind, id]);

export class FieldDrafts {
    #write;
    #delay;
    #schedule;
    #cancel;
    #onError;
    #pending = new Map();
    #queue = Promise.resolve();

    /**
     * @param {object} options
     * @param {(target: object, values: Map<string, string>) => unknown} options.write grava um alvo
     */
    constructor({
        write,
        delay = 300,
        schedule = (fn, ms) => setTimeout(fn, ms),
        cancel = (timer) => clearTimeout(timer),
        onError = (error) => console.error(error),
    }) {
        this.#write = write;
        this.#delay = delay;
        this.#schedule = schedule;
        this.#cancel = cancel;
        this.#onError = onError;
    }

    /** Guarda o valor e reinicia o atraso só deste alvo. */
    put(target, path, value) {
        const key = keyOf(target);
        const draft = this.#pending.get(key) ?? { target: { ...target }, values: new Map() };
        if (draft.timer !== undefined) this.#cancel(draft.timer);
        draft.values.set(path, value);
        draft.timer = this.#schedule(() => this.#send(key), this.#delay);
        this.#pending.set(key, draft);
    }

    /** Valor digitado e ainda não gravado; `undefined` quando não há rascunho. */
    get(target, path) {
        return this.#pending.get(keyOf(target))?.values.get(path);
    }

    /** Grava já tudo o que falta e espera a fila terminar. Nunca rejeita. */
    flush() {
        for (const key of [...this.#pending.keys()]) this.#send(key);
        return this.#queue;
    }

    #send(key) {
        const draft = this.#pending.get(key);
        if (!draft) return;
        this.#cancel(draft.timer);
        this.#pending.delete(key);
        this.#queue = this.#queue
            .then(() => this.#write(draft.target, draft.values))
            .catch((error) => this.#onError(error));
    }
}
