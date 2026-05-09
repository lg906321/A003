class Operation {
  constructor(ops) {
    this.ops = ops || [];
  }

  static insert(text) {
    return { type: 'insert', text };
  }

  static delete(text) {
    return { type: 'delete', text };
  }

  static retain(count) {
    return { type: 'retain', count };
  }

  add(op) {
    this.ops.push(op);
    return this;
  }

  apply(doc) {
    if (typeof doc !== 'string') {
      throw new Error('Document must be a string');
    }

    let result = '';
    let index = 0;
    let opIndex = 0;

    while (opIndex < this.ops.length) {
      const op = this.ops[opIndex];

      if (op.type === 'retain') {
        if (index + op.count > doc.length) {
          console.warn(`Retain ${op.count} exceeds remaining ${doc.length - index}. Truncating.`);
          const actual = Math.min(op.count, doc.length - index);
          result += doc.slice(index, index + actual);
          index += actual;
        } else {
          result += doc.slice(index, index + op.count);
          index += op.count;
        }
      } else if (op.type === 'insert') {
        result += op.text;
      } else if (op.type === 'delete') {
        if (index + op.text.length > doc.length) {
          console.warn(`Delete "${op.text}" exceeds document length. Truncating.`);
          index = doc.length;
        } else {
          const actual = doc.slice(index, index + op.text.length);
          if (actual !== op.text) {
            console.warn(`Delete text mismatch. Expected: "${op.text}", got: "${actual}"`);
          }
          index += op.text.length;
        }
      }

      opIndex++;
    }

    if (index < doc.length) {
      result += doc.slice(index);
    }

    return result;
  }

  static simplify(ops) {
    const result = [];
    for (const op of ops.ops) {
      const last = result[result.length - 1];

      if (last && last.type === op.type) {
        if (op.type === 'retain') {
          last.count += op.count;
          continue;
        } else if (op.type === 'insert' || op.type === 'delete') {
          last.text += op.text;
          continue;
        }
      }

      if (op.type === 'retain' && op.count === 0) {
        continue;
      }
      if ((op.type === 'insert' || op.type === 'delete') && op.text === '') {
        continue;
      }

      result.push({ ...op });
    }

    return new Operation(result);
  }

  static transform(op1, op2) {
    const a = [...op1.ops];
    const b = [...op2.ops];
    const aPrime = [];
    const bPrime = [];

    let i = 0, j = 0;

    while (i < a.length || j < b.length) {
      const aOp = i < a.length ? a[i] : null;
      const bOp = j < b.length ? b[j] : null;

      if (aOp && aOp.type === 'insert') {
        aPrime.push({ ...aOp });
        bPrime.push(Operation.retain(aOp.text.length));
        i++;
        continue;
      }

      if (bOp && bOp.type === 'insert') {
        aPrime.push(Operation.retain(bOp.text.length));
        bPrime.push({ ...bOp });
        j++;
        continue;
      }

      if (!aOp || !bOp) {
        console.warn('Operations of different lengths. Breaking gracefully.');
        break;
      }

      if (aOp.type === 'retain' && bOp.type === 'retain') {
        const min = Math.min(aOp.count, bOp.count);
        if (min > 0) {
          aPrime.push(Operation.retain(min));
          bPrime.push(Operation.retain(min));
        }
        if (aOp.count > min) {
          a[i] = Operation.retain(aOp.count - min);
        } else {
          i++;
        }
        if (bOp.count > min) {
          b[j] = Operation.retain(bOp.count - min);
        } else {
          j++;
        }
        continue;
      }

      if (aOp.type === 'delete' && bOp.type === 'delete') {
        if (aOp.text === bOp.text) {
          i++;
          j++;
          continue;
        }

        const commonLen = Math.min(aOp.text.length, bOp.text.length);
        const aPrefix = aOp.text.slice(0, commonLen);
        const bPrefix = bOp.text.slice(0, commonLen);

        if (aPrefix === bPrefix) {
          if (aOp.text.length > commonLen) {
            a[i] = Operation.delete(aOp.text.slice(commonLen));
          } else {
            i++;
          }
          if (bOp.text.length > commonLen) {
            b[j] = Operation.delete(bOp.text.slice(commonLen));
          } else {
            j++;
          }
          continue;
        }

        console.warn('Delete on different text. Skipping transformation.');
        i++;
        j++;
        continue;
      }

      if (aOp.type === 'delete' && bOp.type === 'retain') {
        aPrime.push({ ...aOp });
        if (aOp.text.length <= bOp.count) {
          i++;
          const remaining = bOp.count - aOp.text.length;
          if (remaining > 0) {
            b[j] = Operation.retain(remaining);
          } else {
            j++;
          }
        } else {
          const remaining = aOp.text.length - bOp.count;
          const partial = Operation.delete(aOp.text.slice(0, bOp.count));
          aPrime.pop();
          aPrime.push(partial);
          a[i] = Operation.delete(aOp.text.slice(bOp.count));
          j++;
        }
        continue;
      }

      if (aOp.type === 'retain' && bOp.type === 'delete') {
        bPrime.push({ ...bOp });
        if (bOp.text.length <= aOp.count) {
          j++;
          const remaining = aOp.count - bOp.text.length;
          if (remaining > 0) {
            a[i] = Operation.retain(remaining);
          } else {
            i++;
          }
        } else {
          const remaining = bOp.text.length - aOp.count;
          const partial = Operation.delete(bOp.text.slice(0, aOp.count));
          bPrime.pop();
          bPrime.push(partial);
          b[j] = Operation.delete(bOp.text.slice(aOp.count));
          i++;
        }
        continue;
      }

      console.warn(`Unknown op combination: ${aOp.type} / ${bOp.type}`);
      i++;
      j++;
    }

    return [Operation.simplify(new Operation(aPrime)), Operation.simplify(new Operation(bPrime))];
  }

  static compose(op1, op2) {
    const a = [...op1.ops];
    const b = [...op2.ops];
    const result = [];

    let i = 0, j = 0;

    while (i < a.length || j < b.length) {
      const aOp = i < a.length ? a[i] : null;
      const bOp = j < b.length ? b[j] : null;

      if (aOp && aOp.type === 'insert') {
        result.push({ ...aOp });
        i++;
        continue;
      }

      if (bOp && bOp.type === 'delete') {
        result.push({ ...bOp });
        j++;
        continue;
      }

      if (!aOp || !bOp) {
        break;
      }

      if (aOp.type === 'retain' && bOp.type === 'retain') {
        const min = Math.min(aOp.count, bOp.count);
        if (min > 0) {
          result.push(Operation.retain(min));
        }
        if (aOp.count > min) {
          a[i] = Operation.retain(aOp.count - min);
        } else {
          i++;
        }
        if (bOp.count > min) {
          b[j] = Operation.retain(bOp.count - min);
        } else {
          j++;
        }
        continue;
      }

      if (aOp.type === 'retain' && bOp.type === 'insert') {
        result.push({ ...bOp });
        j++;
        continue;
      }

      if (aOp.type === 'delete' && bOp.type === 'retain') {
        const min = Math.min(aOp.text.length, bOp.count);
        if (min > 0) {
          result.push(Operation.delete(aOp.text.slice(0, min)));
        }
        if (aOp.text.length > min) {
          a[i] = Operation.delete(aOp.text.slice(min));
        } else {
          i++;
        }
        if (bOp.count > min) {
          b[j] = Operation.retain(bOp.count - min);
        } else {
          j++;
        }
        continue;
      }

      if (aOp.type === 'delete' && bOp.type === 'insert') {
        result.push({ ...bOp });
        j++;
        continue;
      }

      console.warn(`Unknown compose: ${aOp.type} / ${bOp.type}`);
      i++;
      j++;
    }

    while (i < a.length) {
      result.push({ ...a[i] });
      i++;
    }
    while (j < b.length) {
      result.push({ ...b[j] });
      j++;
    }

    return Operation.simplify(new Operation(result));
  }

  invert(doc) {
    const ops = [];
    let index = 0;

    for (const op of this.ops) {
      if (op.type === 'retain') {
        ops.push(Operation.retain(op.count));
        index += op.count;
      } else if (op.type === 'insert') {
        ops.push(Operation.delete(op.text));
      } else if (op.type === 'delete') {
        ops.push(Operation.insert(op.text));
      }
    }

    return new Operation(ops);
  }

  clone() {
    return new Operation(this.ops.map(op => ({ ...op })));
  }

  toJSON() {
    return { ops: this.ops };
  }

  static fromJSON(json) {
    return new Operation(json.ops || []);
  }

  get length() {
    let len = 0;
    for (const op of this.ops) {
      if (op.type === 'retain') {
        len += op.count;
      } else if (op.type === 'insert') {
        len += op.text.length;
      } else if (op.type === 'delete') {
        len += op.text.length;
      }
    }
    return len;
  }

  toString() {
    return this.ops.map(op => {
      if (op.type === 'retain') return `retain(${op.count})`;
      if (op.type === 'insert') return `insert("${op.text}")`;
      if (op.type === 'delete') return `delete("${op.text}")`;
      return JSON.stringify(op);
    }).join(' → ');
  }
}

export default Operation;
